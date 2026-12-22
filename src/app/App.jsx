// cSpell:words ALUXOR AnunciaPro anunciapro aluxor Clóset clóset clósets Cotizacion cotizacion Telefono telefono whatsapp promocion jaladera Jaladera jaladeras Jaladeras tornillería Silicón categoria bano economico descripcion triplay Triplay buro buró Buró burós pzas Vidrieria Carpinteria zoclo herrajes melamina merma cotizador metalnes
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Accessibility,
  Box,
  Calculator,
  ClipboardList,
  Eraser,
  FileText,
  History,
  MessageCircle,
  RefreshCw,
  Ruler,
} from 'lucide-react';
import { useOfflineStatus } from '../pwa.js';
import { storageHelpers } from '../app/config/helpers.js';
import AuthGate from '../components/auth/AuthGate.jsx';
import UserSessionCard from '../components/auth/UserSessionCard.jsx';
import Field from '../components/Field.jsx';
import InspectorPanel from '../components/InspectorPanel.jsx';
import MaterialCalculator from '../components/material-calculator/MaterialCalculator.jsx';
import PlanCanvas3D from '../components/PlanCanvas3D.jsx';
import ProjectFlow from '../components/ProjectFlow.jsx';
import SummaryPanel from '../components/SummaryPanel.jsx';
import IntegrationsSettings from '../components/settings/IntegrationsSettings.jsx';
import { requestBridge } from '../lib/bravo-bridge/client.mjs';
import { supabase } from '../lib/supabase/client.js';
import WorkspaceLayout from '../layouts/WorkspaceLayout.jsx';
import AnnouncementSection from '../sections/AnnouncementSection.jsx';
import AluxorQuoteAppSection from '../sections/AluxorQuoteAppSection.jsx';
import CatalogSection from '../sections/CatalogSection.jsx';
import CutOptimizerSection from '../sections/CutOptimizerSection.jsx';
import QuoteSection from '../sections/QuoteSection.jsx';
import DashboardSection from '../sections/DashboardSection.jsx';
import FabricationSection from '../sections/FabricationSection.jsx';
import HistorySection from '../sections/HistorySection.jsx';
import InventorySection from '../sections/InventorySection.jsx';
import ProductionSection from '../sections/ProductionSection.jsx';
import PurchasesSection, { resolvePurchaseProductionOrderId } from '../sections/PurchasesSection.jsx';
import usePurchaseQuantityReviews from '../hooks/usePurchaseQuantityReviews.js';
import useReceptionItemRealCorrections from '../hooks/useReceptionItemRealCorrections.js';
import ReceivingSection from '../sections/ReceivingSection.jsx';
import SettingsSection from '../sections/SettingsSection.jsx';
import TextSection from '../sections/TextSection.jsx';
import WorkspaceAccessRequestsSection, {
  WorkspaceAccessGate,
} from '../sections/WorkspaceAccessRequestsSection.jsx';
import {
  canAccessSection,
  canManageInventory,
  canManagePurchasing,
} from '../lib/workspace/permissions.js';
import {
  getPurchaseMaterialState,
  getProductionOperationalLabel,
  getProductionOperationalState,
  getQuoteDisplayStatus,
} from '../lib/workflow/projectStatus.js';
import { getProductionReceptionStatusView } from '../lib/receptions/receptionSelectors.js';
import { getBusinessState, scopeRecordsToWorkspace } from '../lib/business-state/index.js';
import { isProjectReadOnly } from '../lib/production/productionEngine.js';
import { productionOrderMatchesQuote } from '../lib/quotes/quoteReference.js';
import {
  applyOversizeResolutionProposal,
  revertOversizeResolutionProposal,
} from '../lib/oversize-resolution/index.js';
import useAuth from '../hooks/useAuth.js';
import useWorkspace from '../hooks/useWorkspace.js';
import useQuotes from '../hooks/useQuotes.js';
import useOptimizationSessions from '../hooks/useOptimizationSessions.js';
import useProduction from '../hooks/useProduction.js';
import usePurchases from '../hooks/usePurchases.js';
import useReception from '../hooks/useReception.js';
import useInventory from '../hooks/useInventory.js';
import useMaterialTraceability from '../hooks/useMaterialTraceability.js';
import useQuickCalculator from '../hooks/useQuickCalculator.js';
import usePlanEditor from '../hooks/usePlanEditor.js';
import useCatalog from '../hooks/useCatalog.js';
import useNavigation from '../hooks/useNavigation.js';
import {
  buildEmptyPurchaseSummary,
  resolveProductionOrderSummary,
  resolvePurchaseSummary,
} from './productionOrderSummary.js';
import {
  Materials,
  Pricing,
  Quote,
  StorageEngine,
  PlanEngine,
} from '../lib/br-engine/index.js';

import {
  APP_VERSION,
  BRAND_NAME,
} from './config/constants.js';
import {
  catalogDefaults,
  defaultTypeDetails,
  formasPlano,
  plantillasPlano,
  quoteProfiles,
  tonos,
} from './config/data.js';
import { guideFor } from './config/guides.js';
import {
  clean,
  decimal,
  formatDimensions,
  money,
  normalizeCatalogItem,
  numberValue,
  percentValue,
  planHelpers,
  positiveNumber,
  quoteHelpers,
  refreshInstalledApp,
  typeOptionsFor,
} from './config/helpers.js';
export function startNewQuoteAndClearProductionSelection(
  startNewQuote,
  setSelectedProductionOrderId,
) {
  const started = startNewQuote();
  if (!started) return false;
  setSelectedProductionOrderId(null);
  return true;
}

export function getHistorySectionReadOnly(canEditWorkspaceQuotes) {
  return !canEditWorkspaceQuotes;
}

export function buildMaterialStudioSession({
  activeSection,
  activeQuoteId = null,
  selectedPieceIds = [],
  hasActiveQuote = false,
  timestamp = Date.now(),
} = {}) {
  return {
    id: `${timestamp}-${activeQuoteId || 'quick'}`,
    sourceSection: activeSection || 'cotizador',
    initialMode: hasActiveQuote ? 'project' : 'quick',
    initialSelectedPieceIds: Array.isArray(selectedPieceIds) ? selectedPieceIds : [],
  };
}

export function canLeaveMaterialStudio({
  hasTemporaryChanges = false,
  confirmDiscard = () => true,
} = {}) {
  return !hasTemporaryChanges || confirmDiscard();
}

export function updateMaterialStudioLegacyWorkingInput(session, input) {
  return session ? { ...session, legacyWorkingInput: input || null } : session;
}

export function resolveLegacyOptimizationInput({
  openedSessionInput,
  materialStudioSession,
  quoteId = null,
} = {}) {
  if (openedSessionInput || materialStudioSession?.quoteId !== quoteId) return null;
  return materialStudioSession?.legacyWorkingInput || null;
}

export function buildLegacyCalculatorTransfer({
  workingInput,
  quoteId = null,
  materials = [],
} = {}) {
  if (!workingInput) return null;
  const material = materials.find((item) => item.id === workingInput.materialId) || {
    id: workingInput.materialId,
    nombre: workingInput.materialName || 'Material temporal',
    ancho: workingInput.formatWidth,
    alto: workingInput.formatHeight,
    grosor: workingInput.thickness,
  };
  return {
    quoteId,
    selectedPieceIds: workingInput.selectedPieceIds,
    material,
    config: workingInput,
    workingInput,
  };
}

export function applyFocusedProjectSelection({
  projectId,
  projects,
  history,
  setFocusedProjectId,
  setSelectedProductionOrderId,
  setSelectedPurchaseId,
  loadHistoryItem,
  preserveSection = null,
  setActiveSection,
}) {
  const project = (Array.isArray(projects) ? projects : [])
    .find((item) => item.id === projectId);
  if (!project) return null;

  setFocusedProjectId(project.id);
  setSelectedProductionOrderId(project.productionOrderId || null);
  setSelectedPurchaseId?.(project.purchaseIds?.[0] || null);
  const projectQuote = (Array.isArray(history) ? history : [])
    .find((item) => item.id === project.quoteId);
  if (projectQuote) loadHistoryItem(projectQuote);
  if (preserveSection) setActiveSection(preserveSection);
  return project;
}

function App() {
  const [largeText, setLargeText] = useState(false);
  const [section, setActiveSection] = useState('inicio');
  const { connected, shellReady } = useOfflineStatus();
  const [inventoryProjectId, setInventoryProjectId] = useState(null);
  const [receivingProjectId, setReceivingProjectId] = useState(null);
  const [receivingTargetReceptionId, setReceivingTargetReceptionId] = useState(null);
  const [receivingTargetPurchaseItemId, setReceivingTargetPurchaseItemId] = useState(null);
  const [receivingTargetReceptionItemId, setReceivingTargetReceptionItemId] = useState(null);
  const [receivingTargetReviewRequestId, setReceivingTargetReviewRequestId] = useState(null);
  const [receivingTargetCorrectionMode, setReceivingTargetCorrectionMode] = useState(false);
  const [focusedProjectId, setFocusedProjectId] = useState(null);
  const [productionNavigationError, setProductionNavigationError] = useState('');
  const [materialStudioSession, setMaterialStudioSession] = useState(null);
  const [floatingSummary, setFloatingSummary] = useState({ x: 24, y: 120, compact: false, minimized: false });
  const authWorkspaceRefreshRef = useRef(null);
  const catalogHydrationRef = useRef({
    setCatalog: () => {},
    setTypeDetails: () => {},
  });
  const productionQuoteSyncRef = useRef(null);
  const productionQuoteNoteSyncRef = useRef(null);
  const quoteDeletionRefreshRef = useRef(null);
  const productionDeletionRefreshRef = useRef(null);
  const projectProductionRef = useRef({ active: null, orders: [] });
  const {
    recovering,
    finishRecovery,
    authSession,
    authLoading,
    signOutLoading,
    handleSignOut,
  } = useAuth({
    refreshWorkspace: (options) => authWorkspaceRefreshRef.current?.(options),
  });
  const {
    activeWorkspace,
    offlineWorkspace,
    activeMembership,
    workspaceLoading,
    workspaceError,
    workspaceAccessStatus,
    availableWorkspaces,
    workspaceCreationLoading,
    workspaceCreationError,
    workspaceCreationSuccess,
    workspaceSettings,
    workspaceSettingsSaving,
    workspaceSettingsError,
    hydratedWorkspaceId,
    appLogo,
    currentWorkspaceRole,
    canManageWorkspaceAccess,
    canEditWorkspaceQuotes,
    canEditWorkspaceSettings,
    refreshWorkspace,
    saveWorkspaceSettings: saveWorkspaceCompanyName,
    handleLogoUpload,
    removeAppLogo,
    createWorkspace,
    selectWorkspace,
  } = useWorkspace({
    authSession,
    catalogDefaults,
    defaultTypeDetails,
    setCatalog: (...args) => catalogHydrationRef.current.setCatalog(...args),
    setTypeDetails: (...args) => catalogHydrationRef.current.setTypeDetails(...args),
    StorageEngine,
    getActiveProductionOrder: () => projectProductionRef.current.active,
  });
  authWorkspaceRefreshRef.current = refreshWorkspace;
  const privateBravoWorkspace=activeWorkspace?.id==='0fa9e274-4612-41e8-b751-63a2c21fb84b';
  const canUseBravoCompanies=Boolean(activeMembership?.membership_status==='active'&&(['owner','admin'].includes(currentWorkspaceRole)||(!privateBravoWorkspace&&currentWorkspaceRole==='sales')));
  const [bravoMode,setBravoMode]=useState(null);
  useEffect(()=>{
    let current=true;const workspaceId=activeWorkspace?.id;
    if(workspaceId&&!privateBravoWorkspace&&canUseBravoCompanies&&!offlineWorkspace){
      requestBridge({supabase,workspaceId,action:'bridge-connections'}).then(r=>{if(current)setBravoMode({workspaceId,mode:r.workspaceMode})}).catch(()=>{if(current)setBravoMode({workspaceId,mode:'quote-only'})});
    }
    return()=>{current=false};
  },[activeWorkspace?.id,privateBravoWorkspace,canUseBravoCompanies,offlineWorkspace?.id]);
  const quoteOnly=Boolean(activeWorkspace&&!privateBravoWorkspace&&canUseBravoCompanies&&(bravoMode?.workspaceId!==activeWorkspace.id||bravoMode.mode==='quote-only'));
  const quoteSections=['empresas-bravo','cotizador','cotizador-aluxor','historial'];
  const activeSection = offlineWorkspace && section !== 'cotizador-aluxor' ? 'cotizador' : quoteOnly&&!quoteSections.includes(section)?'empresas-bravo':section;
  useEffect(() => {
    if (!offlineWorkspace) return;
    if (section !== 'cotizador-aluxor') setActiveSection('cotizador');
    catalogHydrationRef.current.setCatalog(StorageEngine.loadCatalog(storageHelpers));
    catalogHydrationRef.current.setTypeDetails(StorageEngine.loadTypeDetails(storageHelpers));
  }, [offlineWorkspace?.id]);
  const {
    form,
    setForm,
    history,
    activeQuoteIdentity,
    hydratedQuoteWorkspaceId,
    selectedHistoryPreview,
    setSelectedHistoryPreview,
    syncStatus,
    setSyncStatus,
    lastSyncAt,
    legacyHistoryStatus,
    legacyRecoveredCount,
    copied,
    pdfEditor,
    setPdfEditor,
    quoteCollaborationStatus,
    quoteFieldConflicts,
    quoteCollaborators,
    quotePresenceStatus,
    visibleSyncStatus,
    quote,
    dataHealth,
    contextualQuoteSummary,
    materials,
    outputs,
    roleCards,
    professionalAnalysis,
    chainInsights,
    score,
    mainOutput,
    quoteOutput,
    updateDirtyQuoteForm,
    update,
    updateMeasure,
    updateMeasureItem,
    addMeasureItem,
    removeMeasureItem,
    updateMaterialItem,
    updateMaterialOptimizationSession,
    addMaterialItem,
    removeMaterialItem,
    applySuggestedPrices,
    applyQuoteProfile,
    updateAccessoryItem,
    addAccessoryItem,
    removeAccessoryItem,
    saveToHistory,
    syncHistory,
    loadHistoryItem,
    openQuoteFromProduction,
    startNewQuote,
    removeHistoryItem,
    exportHistoryBackup,
    importHistoryBackup,
    updateHistoryStatus,
    copyText,
    openWhatsApp,
    openPrint,
    generateProfessionalPdf,
    handleQuoteFieldFocus,
    handleQuoteFieldBlur,
    syncQuoteNoteFromProduction,
  } = useQuotes({
    authSession,
    authLoading,
    activeWorkspace: activeWorkspace || offlineWorkspace,
    localOnly: Boolean(offlineWorkspace),
    canSyncQuotes: canEditWorkspaceQuotes,
    workspaceAccessStatus,
    activeSection,
    setActiveSection,
    appLogo,
    workspaceSettings,
    syncProductionOrderFromQuote: (...args) => (
      productionQuoteSyncRef.current?.(...args)
    ),
    onQuoteDeleteCommitted: (...args) => quoteDeletionRefreshRef.current?.(...args),
    getActiveProductionOrder: () => projectProductionRef.current.active,
    isQuoteReadOnly: (quoteRecord) => projectProductionRef.current.orders.some((order) => (
      isProjectReadOnly(order) && productionOrderMatchesQuote(order, quoteRecord)
    )),
  });
  const optimizationSessions = useOptimizationSessions({
    workspaceId: activeWorkspace?.id || null,
    quoteId: activeQuoteIdentity?.id || null,
  });
  productionQuoteNoteSyncRef.current = syncQuoteNoteFromProduction;
  const setProjectForm = (updater) => {
    if (isProjectReadOnly(projectProductionRef.current.active)) return false;
    setForm(updater);
    return true;
  };
  const {
    catalog,
    setCatalog,
    typeDetails,
    setTypeDetails,
    currentTypeOptions,
    addTypeDetail,
    updateTypeDetail,
    removeTypeDetail,
    updateCatalogItem,
    addCatalogItem,
    removeCatalogItem,
    applyCatalogItem,
  } = useCatalog({
    form,
    setForm: setProjectForm,
    setActiveSection,
    activeWorkspace,
    hydratedWorkspaceId,
    catalogDefaults,
    defaultTypeDetails,
    StorageEngine,
    normalizeCatalogItem,
    numberValue,
    formatDimensions,
    typeOptionsFor,
  });
  catalogHydrationRef.current = {
    setCatalog,
    setTypeDetails,
  };
  const quickCalculator = useQuickCalculator({
    form,
    setForm: setProjectForm,
    quote,
    Quote,
    Materials,
    Pricing,
    helpers: {
      clean,
      decimal,
      formatDimensions,
      money,
      numberValue,
      percentValue,
      positiveNumber,
      quoteHelpers,
    },
  });
  const {
    quickCalc,
    quickAreaPorPieza,
    quickCostoM2,
    quickCostoLineal,
    quickPricing,
    quickHojasComprar,
    quickPiezasComprar,
    quickCompraSinMerma,
    quickCompraConMerma,
    quickTotalClienteSinMargen,
    quickTotalClienteConMargen,
    quickProfit,
    quickProfitPercent,
    updateQuickCalc,
    quickCalcText,
    applyQuickCalcToMaterial,
    createPieceGroup,
    applyProfessionalMaterial,
  } = quickCalculator;
  const planEditor = usePlanEditor({
    setForm: setProjectForm,
    setActiveSection,
    updateDirtyQuoteForm,
    PlanEngine,
    planHelpers,
    numberValue,
  });
  const {
    planView,
    setPlanView,
    planRotation,
    setPlanRotation,
    planZoom,
    setPlanZoom,
    updatePlanItem,
    addPlanItem,
    removePlanItem,
    syncPlanWithMeasures,
    applyPlanTemplate,
  } = planEditor;
  const {
    productionOrders,
    selectedProductionOrderId,
    productionLoading,
    productionError,
    productionSyncStatus,
    activeProductionOrder,
    canGenerateProductionOrder,
    setSelectedProductionOrderId,
    createProductionOrder: generateProductionOrderFromCurrentQuote,
    updateProductionOrder: handleUpdateProductionOrder,
    deleteProductionOrder: handleDeleteProductionOrder,
    productionDeleteInFlight,
    refreshProduction,
    syncProductionOrderFromQuote,
  } = useProduction({
    authSession,
    activeWorkspace,
    workspaceAccessStatus,
    activeQuoteIdentity,
    form,
    setSyncStatus,
    setActiveSection,
    syncQuoteNoteFromProduction: (...args) => (
      productionQuoteNoteSyncRef.current?.(...args)
    ),
    currentWorkspaceRole,
    onProductionOrderDeleted: (...args) => (
      productionDeletionRefreshRef.current?.(...args)
    ),
  });
  projectProductionRef.current = {
    active: activeProductionOrder,
    orders: productionOrders,
  };
  productionQuoteSyncRef.current = syncProductionOrderFromQuote;
  const {
    purchases,
    activePurchase,
    selectedPurchaseId,
    purchasesLoading,
    purchasesError,
    purchasesSyncStatus,
    setSelectedPurchaseId,
    openPurchase,
    createPurchase,
    updatePurchase,
    updatePurchaseItem,
    amendPurchaseItem,
    updatePurchaseItemFromRemote,
    syncPendingPurchases,
    flushPurchaseSave,
    purchaseStatusForOrder,
    purchasesForOrder,
    refreshPurchases,
  } = usePurchases({
    authSession,
    activeWorkspace,
    workspaceAccessStatus,
    setActiveSection,
    productionOrders,
  });
  const canEditPurchases = canManagePurchasing(currentWorkspaceRole);
  const canEditInventory = canManageInventory(currentWorkspaceRole);
  const receptionCorrections = useReceptionItemRealCorrections({
    workspaceId: activeWorkspace?.id || null,
  });
  const reception = useReception({
    authSession,
    activeWorkspace,
    workspaceAccessStatus,
    purchases,
    productionOrders,
    quotes: history,
    corrections: receptionCorrections.corrections,
    selectedPurchaseId,
  });
  const purchaseReviews = usePurchaseQuantityReviews({ workspaceId: activeWorkspace?.id || null });
  const inventory = useInventory({
    workspaceId: activeWorkspace?.id || null,
    receptions: reception.receptions,
    purchases,
    corrections: receptionCorrections.corrections,
    userId: authSession?.user?.id || null,
    receptionsReady: reception.receptionReady,
  });
  const materialTraceability = useMaterialTraceability({
    workspaceId: activeWorkspace?.id || null,
  });
  async function syncReceptionAndInventory() {
    const purchaseSync = await syncPendingPurchases();
    if (purchaseSync?.synced === false && purchaseSync.reason !== 'unavailable') {
      return { data: null, error: { message: 'No se pudieron sincronizar las correcciones de compra.' } };
    }
    const receptionSync = await reception.syncPendingReceptions();
    if (receptionSync.error) return receptionSync;
    const refreshed = await reception.refreshReceptions();
    if (refreshed.error) return refreshed;
    const reconciled = await inventory.reconcileReceptions({
      receptions: refreshed.data || [],
      purchases,
      corrections: receptionCorrections.corrections,
    });
    if (reconciled.error) return reconciled;
    if (receptionSync.data?.status === 'offline') return receptionSync;
    const inventorySync = await inventory.syncPendingOperations();
    return inventorySync.error ? inventorySync : receptionSync;
  }
  productionDeletionRefreshRef.current = () => Promise.allSettled([
    refreshPurchases(),
    reception.refreshReceptions(),
  ]);
  const canEditReceptions = canEditPurchases || canEditInventory;
  const workspaceId = activeWorkspace?.id || null;
  const scopedHistory = scopeRecordsToWorkspace(history, workspaceId);
  const scopedProductionOrders = scopeRecordsToWorkspace(productionOrders, workspaceId);
  const scopedPurchases = scopeRecordsToWorkspace(purchases, workspaceId);
  const scopedReceptions = scopeRecordsToWorkspace(reception.receptions, workspaceId);
  const scopedInventoryMovements = scopeRecordsToWorkspace(inventory.movements, workspaceId);
  const businessState = useMemo(() => getBusinessState({
    settings: workspaceSettings,
    quotes: scopedHistory,
    productionOrders: scopedProductionOrders,
    purchases: scopedPurchases,
    receptions: scopedReceptions,
    inventoryMovements: scopedInventoryMovements,
    activeProductionOrder,
    workspaceId,
  }), [
    activeProductionOrder,
    scopedHistory,
    scopedProductionOrders,
    scopedPurchases,
    scopedReceptions,
    scopedInventoryMovements,
    workspaceSettings,
    workspaceId,
  ]);
  const focusedProject = businessState.projects.find((project) => (
    project.id === focusedProjectId
  )) || businessState.projects[0] || null;
  const contextualReceptionSummary = businessState.projects.find((project) => (
    project.quoteId === activeQuoteIdentity?.id
    || project.productionOrderId === activeProductionOrder?.id
  ))?.reception || null;

  useEffect(() => {
    const projects = businessState.projects;
    if (!projects.length) {
      if (focusedProjectId !== null) setFocusedProjectId(null);
      return;
    }

    const activeProject = projects.find((project) => (
      project.quoteId === activeQuoteIdentity?.id
    ));
    if (focusedProjectId && activeProject && activeProject.id !== focusedProjectId) {
      setFocusedProjectId(activeProject.id);
      setSelectedProductionOrderId(activeProject.productionOrderId || null);
      return;
    }

    if (!focusedProjectId || !projects.some((project) => project.id === focusedProjectId)) {
      applyFocusedProjectSelection({
        projectId: projects[0].id,
        projects,
        history,
        setFocusedProjectId,
        setSelectedProductionOrderId,
        setSelectedPurchaseId,
        loadHistoryItem,
        preserveSection: activeSection,
        setActiveSection,
      });
    }
  }, [
    activeQuoteIdentity?.id,
    activeSection,
    businessState.projects,
    focusedProjectId,
    history,
    setSelectedPurchaseId,
    setSelectedProductionOrderId,
  ]);
  const activeProductionPurchases = useMemo(() => (
    activeProductionOrder
      ? purchases.filter((purchase) => (
        purchase.productionOrderId === activeProductionOrder.id
        || purchase.production_order_id === activeProductionOrder.id
      ))
      : []
  ), [activeProductionOrder, purchases]);
  const activePurchaseMaterialState = useMemo(() => getPurchaseMaterialState(
    activeProductionPurchases,
    activeProductionOrder,
  ), [activeProductionOrder, activeProductionPurchases]);
  const quoteDisplayStatus = useMemo(() => getQuoteDisplayStatus(
    form,
    activeProductionOrder,
    activePurchaseMaterialState,
  ), [activeProductionOrder, activePurchaseMaterialState, form]);
  const quoteStatusLocked = Boolean(activeProductionOrder);
  const projectReadOnly = isProjectReadOnly(activeProductionOrder);
  const contextualProjectSummary = useMemo(() => ({
    ...contextualQuoteSummary,
    estado: quoteDisplayStatus,
  }), [contextualQuoteSummary, quoteDisplayStatus]);

  const productionSummarySelection = useMemo(() => resolveProductionOrderSummary(
    productionOrders,
    selectedProductionOrderId,
    history,
  ), [history, productionOrders, selectedProductionOrderId]);
  const operationalProductionSummary = useMemo(() => {
    if (!productionSummarySelection.order || !productionSummarySelection.summary) {
      return productionSummarySelection;
    }
    const order = productionSummarySelection.order;
    const relatedPurchases = purchases.filter((purchase) => (
      purchase.productionOrderId === order.id
      || purchase.production_order_id === order.id
    ));
    const receptionState = getProductionReceptionStatusView(
      reception.receptionInbox,
      order.id,
    );
    const operationalState = getProductionOperationalState(
      order,
      getPurchaseMaterialState(relatedPurchases, order),
      receptionState,
    );
    return {
      ...productionSummarySelection,
      summary: {
        ...productionSummarySelection.summary,
        estado: getProductionOperationalLabel(operationalState),
      },
    };
  }, [productionSummarySelection, purchases, reception.receptionInbox]);
  const selectedProductionOrder = productionSummarySelection.order;
  const purchaseSummarySelection = useMemo(() => resolvePurchaseSummary(
    purchases,
    selectedPurchaseId,
    productionOrders,
    history,
  ), [history, productionOrders, purchases, selectedPurchaseId]);
  const emptyPurchaseSummary = useMemo(() => buildEmptyPurchaseSummary(), []);
  const summaryPanelSource = useMemo(() => (
    activeSection === 'produccion' && operationalProductionSummary.summary
      ? operationalProductionSummary.summary
      : activeSection === 'compras'
        ? purchaseSummarySelection.summary || emptyPurchaseSummary
        : contextualProjectSummary
  ), [
    activeSection,
    contextualProjectSummary,
    emptyPurchaseSummary,
    purchaseSummarySelection,
    operationalProductionSummary,
  ]);

  quoteDeletionRefreshRef.current = () => {
    void refreshProduction();
    void refreshPurchases();
  };

  function handleSelectProductionOrder(orderId) {
    setSelectedProductionOrderId(orderId);
  }

  function openMaterialCalculator(options = {}) {
    const contextOptions = options?.currentTarget ? {} : options;
    const currentQuoteId = activeQuoteIdentity?.id || null;
    const initialSelectedPieceIds = optimizationSessions.openedSessionInput
      ?.selectedPieceIds
      || (
        materialStudioSession?.quoteId === currentQuoteId
          ? materialStudioSession?.legacyWorkingInput?.selectedPieceIds
          : null
      )
      || contextOptions.selectedPieceIds
      || [];
    setMaterialStudioSession((current) => ({
      ...buildMaterialStudioSession({
        activeSection: contextOptions.sourceSection || activeSection,
        activeQuoteId: currentQuoteId,
        selectedPieceIds: initialSelectedPieceIds,
        hasActiveQuote: Boolean(
          activeQuoteIdentity
          || form.producto
          || form.clienteNombre
          || quote.measureRows.length,
        ),
      }),
      quoteId: currentQuoteId,
      legacyWorkingInput: current?.quoteId === currentQuoteId
        ? current.legacyWorkingInput || null
        : null,
    }));
    setActiveSection('material-studio');
  }

  function closeMaterialStudio({
    hasTemporaryChanges = false,
    focusPieceId = null,
  } = {}) {
    if (!canLeaveMaterialStudio({
      hasTemporaryChanges,
      confirmDiscard: () => globalThis.confirm?.(
        'Hay una selección o cálculo temporal sin confirmar. ¿Deseas descartarlo y volver a Cotización?',
      ) ?? true,
    })) return;
    setMaterialStudioSession((current) => (
      current?.legacyWorkingInput ? current : null
    ));
    setActiveSection('cotizador');
    if (focusPieceId) {
      globalThis.requestAnimationFrame?.(() => {
        globalThis.document
          ?.querySelector(`[data-quote-field="measureItems.${focusPieceId}.ancho"]`)
          ?.focus();
      });
    }
  }

  function changeMaterialStudioProject({ hasTemporaryChanges = false } = {}) {
    if (!canLeaveMaterialStudio({
      hasTemporaryChanges,
      confirmDiscard: () => globalThis.confirm?.(
        'Hay una selección o cálculo temporal sin confirmar. ¿Deseas descartarlo y cambiar de proyecto?',
      ) ?? true,
    })) return;
    setMaterialStudioSession(null);
    setActiveSection('inicio');
  }

  function updateLegacyOptimizationInput(input) {
    setMaterialStudioSession((current) => (
      updateMaterialStudioLegacyWorkingInput(current, input)
    ));
  }

  function clearLegacyOptimizationInput() {
    setMaterialStudioSession((current) => (
      updateMaterialStudioLegacyWorkingInput(current, null)
    ));
  }

  function applyOversizeProposal(proposal) {
    const result = applyOversizeResolutionProposal(form, proposal);
    if (result.applied) updateDirtyQuoteForm(result.form);
    return result;
  }

  function revertOversizeProposal(proposal) {
    const result = revertOversizeResolutionProposal(form, proposal);
    if (result.reverted) updateDirtyQuoteForm(result.form);
    return result;
  }

  function handleStartNewQuote() {
    startNewQuoteAndClearProductionSelection(
      startNewQuote,
      setSelectedProductionOrderId,
    );
  }
  const {
    menuItems,
  } = useNavigation({
    activeSection,
    setActiveSection,
    currentWorkspaceRole,
    canManageWorkspaceAccess,
    canUseBravoCompanies,quoteOnly,
  });
  const legacyOptimizationInput = resolveLegacyOptimizationInput({
    openedSessionInput: optimizationSessions.openedSessionInput,
    materialStudioSession,
    quoteId: activeQuoteIdentity?.id || null,
  });
  const legacyCalculatorTransfer = buildLegacyCalculatorTransfer({
    workingInput: legacyOptimizationInput,
    quoteId: activeQuoteIdentity?.id || null,
    materials: quote.materialRows,
  });

  function startSummaryDrag(event) {
    if (event.target.closest('button')) return;
    const startX = event.clientX;
    const startY = event.clientY;
    const start = floatingSummary;
    const onMove = (moveEvent) => {
      setFloatingSummary((current) => ({
        ...current,
        x: Math.max(8, start.x + moveEvent.clientX - startX),
        y: Math.max(8, start.y + moveEvent.clientY - startY),
      }));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }

  const input = (field, type = 'text') => (
    <input
      id={field}
      data-quote-field={field}
      data-quote-conflict={quoteFieldConflicts.includes(field) ? 'true' : undefined}
      type={type}
      value={form[field] ?? ''}
      readOnly={projectReadOnly}
      onChange={(event) => update(field, type === 'number' ? numberValue(event.target.value) : event.target.value)}
    />
  );

  const textareaInput = (field) => (
    <textarea
      id={field}
      data-quote-field={field}
      data-quote-conflict={quoteFieldConflicts.includes(field) ? 'true' : undefined}
      value={form[field] ?? ''}
      readOnly={projectReadOnly}
      onChange={(event) => update(field, event.target.value)}
    />
  );

  const renderQuoteTools = () => (
    <>
        {activeSection === 'cotizador-aluxor' && <AluxorQuoteAppSection userId={authSession?.user?.id} workspaceId={activeWorkspace?.id || offlineWorkspace?.id} />}

        {['cotizador', 'cotizador-rellenado'].includes(activeSection) && (
          <QuoteSection
            mode={activeSection === 'cotizador-rellenado' ? 'filled' : 'full'}
            quoteProfiles={quoteProfiles}
            applyQuoteProfile={applyQuoteProfile}
            quickCalc={quickCalc}
            updateQuickCalc={updateQuickCalc}
            form={form}
            quote={quote}
            quoteHelpers={quoteHelpers}
            quickAreaPorPieza={quickAreaPorPieza}
            quickCostoM2={quickCostoM2}
            quickCostoLineal={quickCostoLineal}
            quickHojasComprar={quickHojasComprar}
            quickPiezasComprar={quickPiezasComprar}
            quickCompraSinMerma={quickCompraSinMerma}
            quickCompraConMerma={quickCompraConMerma}
            quickPricing={quickPricing}
            quickTotalClienteSinMargen={quickTotalClienteSinMargen}
            quickTotalClienteConMargen={quickTotalClienteConMargen}
            quickProfit={quickProfit}
            quickProfitPercent={quickProfitPercent}
            decimal={decimal}
            money={money}
            copyText={copyText}
            quickCalcText={quickCalcText}
            applyQuickCalcToMaterial={applyQuickCalcToMaterial}
            onOpenMaterialStudio={offlineWorkspace ? undefined : () => openMaterialCalculator({ sourceSection: 'cotizador' })}
            guideFor={guideFor}
            input={input}
            textareaInput={textareaInput}
            currentTypeOptions={currentTypeOptions}
            update={update}
            updateMeasureItem={updateMeasureItem}
            numberValue={numberValue}
            removeMeasureItem={removeMeasureItem}
            addMeasureItem={addMeasureItem}
            updateMaterialItem={updateMaterialItem}
            removeMaterialItem={removeMaterialItem}
            addMaterialItem={addMaterialItem}
            updateAccessoryItem={updateAccessoryItem}
            removeAccessoryItem={removeAccessoryItem}
            addAccessoryItem={addAccessoryItem}
            dataHealth={dataHealth}
            floatingSummary={floatingSummary}
            startSummaryDrag={startSummaryDrag}
            setFloatingSummary={setFloatingSummary}
            saveToHistory={saveToHistory}
            openPrint={openPrint}
            openWhatsApp={openWhatsApp}
            chainInsights={chainInsights}
            professionalAnalysis={professionalAnalysis}
            collaborationStatus={offlineWorkspace || !connected ? 'Modo local' : quoteCollaborationStatus}
            legacyHistoryStatus={legacyHistoryStatus}
            quoteFieldConflicts={quoteFieldConflicts}
            quoteCollaborators={quoteCollaborators}
            quotePresenceStatus={quotePresenceStatus}
            onQuoteFieldFocus={handleQuoteFieldFocus}
            onQuoteFieldBlur={handleQuoteFieldBlur}
            quoteDisplayStatus={quoteDisplayStatus}
            quoteStatusLocked={quoteStatusLocked}
            readOnly={projectReadOnly}
            onOpenProduction={offlineWorkspace ? undefined : () => {
              if (activeProductionOrder) setSelectedProductionOrderId(activeProductionOrder.id);
              setActiveSection('produccion');
            }}
            onCancelProject={() => update('estadoCotizacion', 'Cancelada')}
          />
        )}
        {pdfEditor && (
          <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Editar documento profesional">
            <section className="panel pdf-editor-modal">
              <div className="section-head">
                <div>
                  <h2>Editar documento profesional</h2>
                  <p>Revisa el documento antes de generar PDF cliente o interno.</p>
                </div>
              </div>
              <div className="actions compact">
                <button type="button" className={pdfEditor.view === 'client' ? '' : 'ghost'} onClick={() => setPdfEditor((current) => ({ ...current, view: 'client' }))}>Vista cliente</button>
                <button type="button" className={pdfEditor.view === 'business' ? '' : 'ghost'} onClick={() => setPdfEditor((current) => ({ ...current, view: 'business' }))}>Vista interna</button>
              </div>
              <div className="form-grid">
                {[
                  ['titulo', 'Título'],
                  ['cliente', 'Cliente'],
                  ['vigencia', 'Vigencia'],
                  ['anticipo', 'Anticipo'],
                  ['saldo', 'Saldo'],
                  ['total', 'Total'],
                ].map(([field, label]) => (
                  <Field key={field} id={`pdf-${field}`} label={label}>
                    <input
                      id={`pdf-${field}`}
                      value={pdfEditor.doc[field] || ''}
                      readOnly={projectReadOnly}
                      onChange={(event) => setPdfEditor((current) => ({ ...current, doc: { ...current.doc, [field]: event.target.value } }))}
                    />
                  </Field>
                ))}
                {[
                  ['descripcion', 'Descripción'],
                  ['partidas', 'Partidas'],
                  ['condiciones', 'Condiciones'],
                  ['notas', 'Notas'],
                ].map(([field, label]) => (
                  <Field key={field} id={`pdf-${field}`} label={label}>
                    <textarea
                      id={`pdf-${field}`}
                      value={pdfEditor.doc[field] || ''}
                      readOnly={projectReadOnly}
                      onChange={(event) => setPdfEditor((current) => ({ ...current, doc: { ...current.doc, [field]: event.target.value } }))}
                    />
                  </Field>
                ))}
              </div>
              <div className="pdf-preview">
                <h3>{pdfEditor.view === 'business' ? 'Vista interna' : 'Vista cliente'}</h3>
                <p><strong>Total:</strong> {pdfEditor.doc.total}</p>
                <p><strong>Anticipo:</strong> {pdfEditor.doc.anticipo} · <strong>Saldo:</strong> {pdfEditor.doc.saldo}</p>
                {pdfEditor.view === 'business' && (
                  <p><strong>Interno:</strong> costo {money(quote.internalTotal)}, utilidad {money(quote.profit)}, margen {decimal(quote.profitPercent, 1)}%.</p>
                )}
              </div>
              <div className="actions">
                <button type="button" onClick={() => generateProfessionalPdf('client')}><FileText size={18} /> Generar PDF cliente</button>
                <button type="button" className="ghost" onClick={() => generateProfessionalPdf('business')}><ClipboardList size={18} /> Generar PDF interno</button>
                <button type="button" className="ghost" onClick={() => setPdfEditor(null)}>Cancelar</button>
              </div>
            </section>
          </div>
        )}
    </>
  );

  if (offlineWorkspace && authSession && !recovering && !authLoading) {
    const embedded = activeSection === 'cotizador-aluxor';
    return (
      <main className="content offline-quotes">
        <section className="panel">
          <p className="eyebrow">Sin conexión · {offlineWorkspace.name}</p>
          <h1>{embedded ? 'Cotizador ALUXOR' : 'Cotización local'}</h1>
          <p role="status">{embedded
            ? 'El historial de ALUXOR se guarda en este dispositivo. El lector de imágenes requiere internet.'
            : visibleSyncStatus}</p>
          <div className="actions">
            <button type="button" onClick={() => setActiveSection(embedded ? 'cotizador' : 'cotizador-aluxor')}>
              {embedded ? 'Volver al cotizador' : 'Cotizador ALUXOR'}
            </button>
            {!embedded && <>
              <button type="button" onClick={saveToHistory}>Guardar en dispositivo</button>
              <button type="button" onClick={() => openPrint('client')}>PDF</button>
              <button type="button" className="ghost" onClick={handleStartNewQuote}>Nueva cotización</button>
            </>}
          </div>
          {!embedded && <>
            <details>
              <summary>Guardadas en este dispositivo ({history.length})</summary>
              <div className="actions">
                {history.map(item => (
                  <button key={item.id} type="button" className="ghost" onClick={() => loadHistoryItem(item)}>
                    {item.folio} · {item.clienteNombre} · {money(item.total)}
                  </button>
                ))}
              </div>
            </details>
            <details>
              <summary>Catálogo local</summary>
              <div className="actions">
                {catalog.map(item => (
                  <button key={item.id} type="button" className="ghost" onClick={() => applyCatalogItem(item)}>
                    {item.nombre} · {money(item.precio)}
                  </button>
                ))}
              </div>
            </details>
          </>}
        </section>
        <section className="work-layer">{renderQuoteTools()}</section>
      </main>
    );
  }

  return (
    <AuthGate session={authSession} loading={authLoading} recovering={recovering} finishRecovery={finishRecovery}>
      {workspaceLoading
        || !activeWorkspace
        || hydratedWorkspaceId !== activeWorkspace.id
        || hydratedQuoteWorkspaceId !== activeWorkspace.id ? (
        <WorkspaceAccessGate
          status={workspaceAccessStatus}
          error={workspaceError}
          loading={
            workspaceLoading
            || signOutLoading
            || (!workspaceAccessStatus && !workspaceError)
          }
          onSignOut={handleSignOut}
        />
      ) : (
      <main className={largeText ? 'workspace-shell large-text' : 'workspace-shell'}>
      <WorkspaceLayout
        sidebar={(
          <div className="workspace-sidebar-stack">
        <div className="brand-card">
          <img
            src={appLogo || '/branding/br-logo-horizontal.png'}
            alt="ALUXOR / BosqueReal · Cotizador profesional"
            className={appLogo ? 'brand-logo' : 'brand-logo brand-logo-official'}
          />
          {appLogo && (
            <div>
              <strong>{workspaceSettings?.company_name || BRAND_NAME}</strong>
              <span>Cotizador profesional</span>
            </div>
          )}
        </div>

        <UserSessionCard
          user={authSession?.user}
          workspace={activeWorkspace}
          membership={activeMembership}
          onSignOut={handleSignOut}
          loading={workspaceLoading || signOutLoading}
        />

        {workspaceError && (
          <p className="workspace-session-error" role="alert">{workspaceError}</p>
        )}

        {activeSection !== 'material-studio' && <SummaryPanel
          key={activeSection === 'produccion'
            ? selectedProductionOrderId
            : activeSection === 'compras' ? selectedPurchaseId : 'quote-summary'}
          proyecto={summaryPanelSource.nombre}
          descripcion={summaryPanelSource.descripcion}
          totalCliente={money(summaryPanelSource.quote.total)}
          costoInterno={money(summaryPanelSource.quote.internalTotal)}
          utilidad={money(summaryPanelSource.quote.profit)}
          anticipo={money(summaryPanelSource.quote.deposit)}
          saldo={money(summaryPanelSource.quote.rest)}
          estadoProyecto={summaryPanelSource.estado}
          riesgos={summaryPanelSource.riesgos}
          indicadores={summaryPanelSource.indicadores}
          progreso={summaryPanelSource.progreso}
          onWhatsApp={openWhatsApp}
          onPdf={() => openPrint('client')}
          onGuardar={saveToHistory}
          onHistorial={() => setActiveSection('historial')}
          canSave={canEditWorkspaceQuotes && !projectReadOnly}
        />}

        <nav className="menu" aria-label="Secciones principales">
          {menuItems.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className={activeSection === id ? 'active' : ''}
              onClick={() => {
                if (id === 'inventario') setInventoryProjectId(null);
                if (id === 'recepcion') setReceivingProjectId(null);
                setActiveSection(id);
              }}
            >
              <Icon size={18} />
              {label}
            </button>
          ))}
          {!quoteOnly && canAccessSection(currentWorkspaceRole, 'plano') && (
            <button type="button" className={activeSection === 'plano' ? 'active' : ''} onClick={() => setActiveSection('plano')}>
              <Box size={18} />
              Plano 3D
            </button>
          )}
        </nav>

        <div className="sync-card">
          <RefreshCw size={18} />
          <div>
            <strong>{visibleSyncStatus}</strong>
            <span>{lastSyncAt ? `Última sincronización: ${lastSyncAt}` : visibleSyncStatus.includes('Sin conexión') ? 'Usando copia local' : 'Local + nube'}</span>
          </div>
        </div>

        <button type="button" className="access-button" onClick={() => setLargeText((value) => !value)}>
          <Accessibility size={18} />
          Letra grande
        </button>
        <button type="button" className="ghost" disabled={!connected} onClick={refreshInstalledApp}>
          <RefreshCw size={18} />
          Actualizar app
        </button>
          </div>
        )}

        content={(
      <section className={activeSection === 'material-studio' ? 'content material-studio-content' : 'content'}>
        {activeSection !== 'material-studio' && (
        <>
        {!connected && <p role="status" className="panel">Sin internet · {visibleSyncStatus}</p>}
        {connected && shellReady && canEditWorkspaceQuotes && activeSection === 'cotizador' && (
          <p className="eyebrow">Cotizador disponible sin conexión con sesión vigente</p>
        )}
        <div className="project-context-layer">
        <header className="hero hero-compact">
          <div className="hero-main">
            <div className="hero-status-row">
              <p className="eyebrow">Proyecto activo · Versión {APP_VERSION}</p>
              <span>{projectReadOnly ? 'Proyecto entregado · Solo lectura' : quoteDisplayStatus}</span>
            </div>

            <div className="hero-brand-line hero-title-row">
              <img
                src={appLogo || '/branding/br-logo-horizontal.png'}
                alt="ALUXOR / BosqueReal · Cotizador profesional"
                className={appLogo ? 'hero-logo' : 'hero-logo hero-logo-official'}
              />
              <div>
                <h1>{focusedProject?.projectName || form.producto || 'Proyecto sin nombre'}</h1>
                <p>{focusedProject?.customerName || form.clienteNombre || 'Cliente no registrado'} · Responsable: Taller ALUXOR</p>
              </div>
            </div>

            <div className="hero-project-meta compact-meta">
              <span>Avance <strong>{decimal(focusedProject?.progress ?? dataHealth.score, 0)}%</strong></span>
              <span>Entrega <strong>{focusedProject?.deliveryDate || form.entrega || 'Entrega sin programar'}</strong></span>
              <span>Próxima acción <strong>{focusedProject?.recommendedAction || 'Revisar datos'}</strong></span>
            </div>
          </div>

          <div className="hero-actions hero-actions-compact">
            <button type="button" className="ghost" disabled={!connected} onClick={refreshInstalledApp}><RefreshCw size={16} /> Actualizar</button>
            {canEditWorkspaceQuotes && (
              <button type="button" className="ghost" onClick={handleStartNewQuote}><History size={16} /> Nueva cotización</button>
            )}
            {canEditWorkspaceQuotes && ['cotizador', 'cotizador-rellenado'].includes(activeSection) && activeQuoteIdentity && (
              <button
                type="button"
                className="ghost"
                disabled={!activeProductionOrder && !canGenerateProductionOrder}
                onClick={generateProductionOrderFromCurrentQuote}
              >
                <ClipboardList size={16} />
                {activeProductionOrder ? 'Ver Orden de Producción' : 'Generar Orden de Producción'}
              </button>
            )}
            <button type="button" className="ghost" onClick={() => setActiveSection('textos')}><FileText size={16} /> Textos</button>
            <button type="button" className="ghost" onClick={() => openMaterialCalculator()}><Calculator size={16} /> Calcular material</button>
            <button type="button" onClick={openWhatsApp}><MessageCircle size={16} /> WhatsApp</button>
            <button type="button" onClick={() => openPrint('client')}><FileText size={16} /> PDF</button>
          </div>
        </header>
        </div>

        <div className="workflow-layer">
          <ProjectFlow
            activeSection={activeSection}
            projectName={focusedProject?.projectName || form.producto || 'Proyecto sin nombre'}
            projectStatus={focusedProject?.status || quoteDisplayStatus}
            customer={focusedProject?.customerName || form.clienteNombre || 'Cliente no registrado'}
            progress={focusedProject?.progress ?? dataHealth.score}
            total={quote.total}
            nextAction={focusedProject?.recommendedAction || 'Revisar datos'}
          />
        </div>
        </>
        )}
        <section className="work-layer">

        {activeSection === 'inicio' && (
          <DashboardSection
            businessState={businessState}
            selectedProjectId={focusedProject?.id || null}
            onSelectProject={(projectId) => applyFocusedProjectSelection({
              projectId,
              projects: businessState.projects,
              history,
              setFocusedProjectId,
              setSelectedProductionOrderId,
              setSelectedPurchaseId,
              loadHistoryItem,
              preserveSection: 'inicio',
              setActiveSection,
            })}
            money={money}
            onOpenProject={(project) => {
              applyFocusedProjectSelection({
                projectId: project.id,
                projects: businessState.projects,
                history,
                setFocusedProjectId,
                setSelectedProductionOrderId,
                setSelectedPurchaseId,
                loadHistoryItem,
                setActiveSection,
              });
            }}
            onOpenSection={(sectionId, project) => {
              if (sectionId === 'produccion' && project?.productionOrderId) {
                setSelectedProductionOrderId(project.productionOrderId);
              }
              setActiveSection(sectionId);
            }}
          />
        )}

        {activeSection === 'material-studio' && (
          <MaterialCalculator
            key={materialStudioSession?.id}
            context={{
              quoteId: activeQuoteIdentity?.id || null,
              projectId: activeProductionOrder?.id || null,
              projectName: form.producto,
              customerName: form.clienteNombre,
              sourceSection: materialStudioSession?.sourceSection,
            }}
            pieces={quote.measureRows}
            pieceGroups={Quote.pieceGroupsFromForm(form, quoteHelpers)}
            materials={[
              ...Quote.materialItemsFromForm(form, quote.areaTotal, quoteHelpers),
              ...catalog
                .filter((item) => item.materialCotizacion)
                .map((item) => ({
                  id: `catalog-${item.id}`,
                  nombre: item.materialCotizacion,
                  categoria: item.categoria,
                  tipoCompra: item.unidad === 'metro lineal' ? 'lineal' : 'area',
                  unidad: item.unidad || 'm²',
                  costoUnitario: numberValue(item.costo),
                  precioUnitario: numberValue(item.precio),
                  merma: numberValue(item.merma),
                }))
                .filter((catalogMaterial) => (
                  !Quote.materialItemsFromForm(form, quote.areaTotal, quoteHelpers)
                    .some((material) => material.nombre === catalogMaterial.nombre)
                )),
            ]}
            money={money}
            readOnly={projectReadOnly}
            initialMode={materialStudioSession?.initialMode || 'project'}
            initialSelectedPieceIds={materialStudioSession?.initialSelectedPieceIds}
            optimizationSessionInput={optimizationSessions.openedSessionInput}
            legacyOptimizationInput={legacyOptimizationInput}
            onApplySelectionToSession={(input) => (
              optimizationSessions.setOpenedSessionInput(input, {
                changedAt: new Date().toISOString(),
                changedBy: authSession?.user?.id || null,
              })
            )}
            onApplySelectionToLegacy={updateLegacyOptimizationInput}
            onClearLegacySelection={clearLegacyOptimizationInput}
            onApplyOversizeProposal={applyOversizeProposal}
            onRevertOversizeProposal={revertOversizeProposal}
            onCreateGroup={createPieceGroup}
            onApply={applyProfessionalMaterial}
            onBack={closeMaterialStudio}
            onChangeProject={changeMaterialStudioProject}
          />
        )}

        {activeSection === 'anuncio' && (
          <AnnouncementSection
            form={form}
            update={update}
            guideFor={guideFor}
            input={input}
            textareaInput={textareaInput}
            currentTypeOptions={currentTypeOptions}
            tonos={tonos}
            mainOutput={mainOutput}
            copyText={copyText}
            readOnly={projectReadOnly}
          />
        )}

        {renderQuoteTools()}

        {activeSection === 'catalogo' && (
          <CatalogSection
            catalog={catalog}
            addCatalogItem={addCatalogItem}
            updateCatalogItem={updateCatalogItem}
            numberValue={numberValue}
            applyCatalogItem={applyCatalogItem}
            removeCatalogItem={removeCatalogItem}
            readOnly={projectReadOnly}
          />
        )}

        {activeSection === 'produccion' && (
          <ProductionSection
            productionOrders={productionOrders}
            selectedProductionOrderId={selectedProductionOrderId}
            onSelectProductionOrder={handleSelectProductionOrder}
            onOpenQuote={openQuoteFromProduction}
            onUpdateProductionOrder={handleUpdateProductionOrder}
            onDeleteProductionOrder={handleDeleteProductionOrder}
            canDeleteProductionOrder={currentWorkspaceRole === 'owner'}
            productionDeleteInFlight={productionDeleteInFlight}
            onCreatePurchase={createPurchase}
            onOpenPurchase={openPurchase}
            purchaseStatusForOrder={purchaseStatusForOrder}
            purchasesForOrder={purchasesForOrder}
            canManagePurchases={canEditPurchases}
            productionLoading={productionLoading}
            productionError={productionError}
            productionNavigationError={productionNavigationError}
            productionSyncStatus={productionSyncStatus}
            onCalculateMaterial={() => openMaterialCalculator({ sourceSection: 'produccion' })}
            receptionInbox={reception.receptionInbox}
            onOpenReceiving={(purchaseId) => {
              setSelectedPurchaseId(purchaseId || null);
              setReceivingProjectId(purchases.find((purchase) => purchase.id === purchaseId)?.quoteId || null);
              setActiveSection('recepcion');
            }}
          />
        )}

        {activeSection === 'compras' && (
          <PurchasesSection
            purchases={purchases}
            productionOrders={productionOrders}
            quotes={history}
            workspaceId={activeWorkspace?.id}
            activePurchase={activePurchase}
            selectedPurchaseId={selectedPurchaseId}
            setSelectedPurchaseId={setSelectedPurchaseId}
            updatePurchase={updatePurchase}
            updatePurchaseItem={updatePurchaseItem}
            amendPurchaseItem={amendPurchaseItem}
            purchaseQuantityReviewRequests={purchaseReviews.requests}
            createPurchaseQuantityReviewRequest={purchaseReviews.createRequest}
            reviewPurchaseQuantityReviewRequest={purchaseReviews.reviewRequest}
            authorizePurchaseQuantityCorrection={purchaseReviews.authorizeCorrection}
            completePurchaseQuantityReviewRequest={purchaseReviews.completeRequest}
            cancelPurchaseQuantityReviewRequest={purchaseReviews.cancelRequest}
            onCreateReceptionItemRealCorrection={receptionCorrections.createCorrection}
            purchaseQuantityReviewsLoading={purchaseReviews.loading}
            purchaseQuantityReviewsError={purchaseReviews.error}
            currentUserId={authSession?.user?.id || null}
            updatePurchaseItemFromRemote={updatePurchaseItemFromRemote}
            syncPendingPurchases={syncPendingPurchases}
            traceEvents={materialTraceability.events}
            actorRole={currentWorkspaceRole}
            flushPurchaseSave={flushPurchaseSave}
            purchasesLoading={purchasesLoading}
            purchasesError={purchasesError}
            purchasesSyncStatus={purchasesSyncStatus}
            canManage={canEditPurchases}
            onOpenProduction={(purchase) => {
              const productionOrderId = resolvePurchaseProductionOrderId(purchase);
              const relatedOrder = productionOrders.find((order) => order.id === productionOrderId);
              if (!productionOrderId || !relatedOrder) {
                setProductionNavigationError('No se encontró la orden de producción relacionada.');
                setActiveSection('produccion');
                return;
              }
              setProductionNavigationError('');
              setSelectedProductionOrderId(relatedOrder.id);
              setActiveSection('produccion');
            }}
            onOpenReceiving={(purchase) => {
              setSelectedPurchaseId(purchase?.id || null);
              setReceivingProjectId(purchase?.quoteId || null);
              setActiveSection('recepcion');
            }}
            onOpenInventory={(purchase) => {
              const relatedQuote = history.find((item) => item.id === purchase?.quoteId);
              if (relatedQuote) loadHistoryItem(relatedQuote);
              setInventoryProjectId(purchase?.quoteId || null);
              setActiveSection('inventario');
            }}
            receptionInbox={reception.receptionInbox}
            receptions={reception.receptions}
            corrections={receptionCorrections.corrections}
            inventoryMovements={inventory.movements}
            money={money}
            decimal={decimal}
          />
        )}

        {activeSection === 'recepcion' && (
          <ReceivingSection
            form={form}
            purchases={purchases}
            activePurchase={reception.activePurchase}
            activePurchaseView={reception.activePurchaseView}
            summary={reception.receptionSummary}
            inbox={reception.receptionInbox}
            events={reception.receptionEvents}
            notifications={reception.receptionNotifications}
            receptions={reception.receptions}
            corrections={receptionCorrections.corrections}
            pendingOperations={reception.pendingOperations}
            receptionLoading={reception.receptionLoading}
            receptionError={reception.receptionError}
            receptionSyncStatus={reception.receptionSyncStatus}
            conflicts={reception.receptionConflicts}
            onSelectPurchase={setSelectedPurchaseId}
            onOpenReviewReception={(review, target = {}) => {
              const purchase = purchases.find((item) => item.id === review.purchaseId);
              setSelectedPurchaseId(review.purchaseId);
              setReceivingProjectId(purchase?.quoteId || review.projectId || null);
              setReceivingTargetReceptionId(null);
              setReceivingTargetPurchaseItemId(review.purchaseItemId);
              setReceivingTargetReceptionItemId(target.receptionItemId || null);
              setReceivingTargetReviewRequestId(review.id);
              setReceivingTargetCorrectionMode(target.correctionMode === true);
              setActiveSection('recepcion');
              setTimeout(() => setReceivingTargetReceptionId(review.receptionId), 0);
            }}
            onClearCorrectionTarget={() => {
              setReceivingTargetReceptionId(null);
              setReceivingTargetPurchaseItemId(null);
              setReceivingTargetReceptionItemId(null);
              setReceivingTargetReviewRequestId(null);
              setReceivingTargetCorrectionMode(false);
            }}
            onOpenProject={(row) => {
              const quote = history.find((item) => item.id === row.quoteId);
              if (quote) loadHistoryItem(quote);
              if (row.productionOrderId) setSelectedProductionOrderId(row.productionOrderId);
              setActiveSection(row.productionOrderId ? 'produccion' : 'cotizador');
            }}
            onSave={reception.saveReception}
            onDelete={reception.removeReception}
            onSync={syncReceptionAndInventory}
            onAmendPurchaseItem={amendPurchaseItem}
            purchaseQuantityReviewRequests={purchaseReviews.requests}
            completePurchaseQuantityReviewRequest={purchaseReviews.completeRequest}
            onCreateReceptionItemRealCorrection={receptionCorrections.createCorrection}
            purchaseQuantityReviewsLoading={purchaseReviews.loading}
            purchaseQuantityReviewsError={purchaseReviews.error}
            currentUserId={authSession?.user?.id || null}
            traceEvents={materialTraceability.events}
            inventoryMovements={inventory.movements}
            workspaceId={activeWorkspace?.id || null}
            actorRole={currentWorkspaceRole}
            initialProjectId={receivingProjectId}
            targetReceptionId={receivingTargetReceptionId}
            targetPurchaseItemId={receivingTargetPurchaseItemId}
            targetReceptionItemId={receivingTargetReceptionItemId}
            targetReviewRequestId={receivingTargetReviewRequestId}
            targetCorrectionMode={receivingTargetCorrectionMode}
            decimal={decimal}
            readOnly={!canEditReceptions}
          />
        )}

        {activeSection === 'inventario' && (
          <InventorySection
            form={form}
            quote={quote}
            money={money}
            decimal={decimal}
            readOnly={projectReadOnly}
            workspaceId={activeWorkspace?.id || null}
            canManageDurableInventory={canEditInventory}
            movements={inventory.movements}
            inventorySummary={inventory.summary}
            inventorySnapshot={inventory.snapshot}
            inventoryKardex={inventory.kardex}
            inventoryLoading={inventory.loading}
            inventoryError={inventory.error}
            createInventoryMovement={inventory.createMovement}
            reverseInventoryMovement={inventory.reverseMovement}
            createInventoryTransfer={inventory.createTransfer}
            syncInventoryPendingOperations={inventory.syncPendingOperations}
            inventoryPendingOperations={inventory.pendingOperations}
            inventoryConflicts={inventory.conflicts}
            inventoryConnectionState={inventory.connectionState}
            inventoryRealtimeState={inventory.realtimeState}
            purchases={purchases}
            receptions={reception.receptions}
            quotes={history}
            initialProjectId={inventoryProjectId}
            traceEvents={materialTraceability.events}
            canPurgeHistory={currentWorkspaceRole === 'owner'}
            purgeTraceEvent={materialTraceability.purgeEvent}
          />
        )}

        {activeSection === 'fabricacion' && (
          <FabricationSection
            form={form}
            quote={quote}
            decimal={decimal}
            projectStatus={quoteDisplayStatus}
            readOnly={projectReadOnly}
          />
        )}

        {activeSection === 'corte' && (
          <CutOptimizerSection
            quote={quote}
            decimal={decimal}
            readOnly={projectReadOnly}
            contextQuoteId={activeQuoteIdentity?.id || null}
            calculatorTransfer={legacyCalculatorTransfer}
            optimizationSessions={optimizationSessions}
            optimizationSessionContext={{
              workspaceId: activeWorkspace?.id || null,
              quoteId: activeQuoteIdentity?.id || null,
              userId: authSession?.user?.id || null,
            }}
            onActivateSessionReference={updateMaterialOptimizationSession}
            onSessionCreated={clearLegacyOptimizationInput}
            onCalculateMaterial={(payload) => openMaterialCalculator({
              sourceSection: 'corte',
              ...payload,
            })}
          />
        )}

        {activeSection === 'empresas-bravo' && canUseBravoCompanies && (
          <section className="panel">
            <h2>Empresas BRavo</h2>
            <label>Espacio de trabajo <select value={activeWorkspace.id} onChange={e=>selectWorkspace(e.target.value)}>
              {(availableWorkspaces||[]).filter(x=>x.membership?.membership_status==='active'&&['owner','admin','sales'].includes(x.membership?.role)).map(x=><option key={x.workspace.id} value={x.workspace.id}>{x.workspace.name||x.workspace.id}{x.workspace.id==='0fa9e274-4612-41e8-b751-63a2c21fb84b'?' · Privado':''}</option>)}
            </select></label>
            <IntegrationsSettings key={activeWorkspace.id} activeWorkspaceId={activeWorkspace.id} canManage={canEditWorkspaceSettings} canUse={canUseBravoCompanies}
              onWorkspaceMode={mode=>setBravoMode({workspaceId:activeWorkspace.id,mode})}
              onOpenQuote={company=>setActiveSection(company.partner_id==='4d5f8b63-d49f-4a41-9e10-5a66ba211001'?'cotizador-aluxor':'cotizador')} />
          </section>
        )}

        {activeSection === 'ajustes' && (
          <SettingsSection
            appLogo={appLogo}
            settings={workspaceSettings}
            canManage={canEditWorkspaceSettings && !projectReadOnly}
            isOwner={currentWorkspaceRole === 'owner'}
            saving={workspaceSettingsSaving}
            error={workspaceSettingsError}
            onSaveCompanyName={saveWorkspaceCompanyName}
            onLogoUpload={handleLogoUpload}
            onRemoveLogo={removeAppLogo}
            activeProductionOrder={activeProductionOrder}
            availableWorkspaces={availableWorkspaces}
            activeWorkspaceId={activeWorkspace?.id || ''}
            onSelectWorkspace={selectWorkspace}
            onCreateWorkspace={createWorkspace}
            canCreateWorkspace={Boolean(activeMembership?.membership_status === 'active')}
            creatingWorkspace={workspaceCreationLoading}
            workspaceCreationError={workspaceCreationError}
            workspaceCreationSuccess={workspaceCreationSuccess}
          />
        )}

        {activeSection === 'solicitudes-acceso' && canManageWorkspaceAccess && (
          <WorkspaceAccessRequestsSection
            workspaceId={activeWorkspace.id}
            currentMembership={activeMembership}
          />
        )}

        {activeSection === 'historial' && (
          <HistorySection
            syncStatus={visibleSyncStatus}
            lastSyncAt={lastSyncAt}
            legacyRecoveredCount={legacyRecoveredCount}
            exportHistoryBackup={exportHistoryBackup}
            importHistoryBackup={importHistoryBackup}
            syncHistory={syncHistory}
            history={history}
            money={money}
            updateHistoryStatus={updateHistoryStatus}
            loadHistoryItem={loadHistoryItem}
            removeHistoryItem={removeHistoryItem}
            selectedHistoryPreview={selectedHistoryPreview}
            selectHistoryPreview={setSelectedHistoryPreview}
            readOnly={getHistorySectionReadOnly(canEditWorkspaceQuotes)}
            productionOrders={productionOrders}
            purchases={purchases}
            receptionEvents={reception.receptionEvents}
            onOpenProduction={(order) => {
              setSelectedProductionOrderId(order.id);
              setActiveSection('produccion');
            }}
          />
        )}

        {activeSection === 'textos' && (
          <TextSection
            outputs={outputs}
            quoteOutput={quoteOutput}
            copyText={copyText}
          />
        )}

        {activeSection === 'plano' && (
          <section className="panel-grid two-cols">
            <article className="panel">
              <div className="section-head">
                <div>
                  <h2>Plano SVG y vista 3D</h2>
                  <p>Arma piezas por medida, usa plantillas o sincroniza con la cotización.</p>
                </div>
                {!projectReadOnly && <button type="button" className="ghost" onClick={syncPlanWithMeasures}><Ruler size={18} /> Usar medidas</button>}
              </div>
              <div className="actions compact">
                {plantillasPlano.map((template) => (
                  <button key={template.id} type="button" className="ghost" disabled={projectReadOnly} onClick={() => applyPlanTemplate(template)}>{template.label}</button>
                ))}
              </div>
              {PlanEngine.planItemsFromForm(form, planHelpers).map((item) => (
                <div key={item.id} className="row-card plan-row">
                  <input readOnly={projectReadOnly} value={item.nombre} onChange={(event) => updatePlanItem(item.id, 'nombre', event.target.value)} aria-label="Nombre de pieza" />
                  <select disabled={projectReadOnly} value={item.forma} onChange={(event) => updatePlanItem(item.id, 'forma', event.target.value)} aria-label="Forma">
                    {formasPlano.map((forma) => <option key={forma}>{forma}</option>)}
                  </select>
                  <input readOnly={projectReadOnly} type="number" value={item.ancho} onChange={(event) => updatePlanItem(item.id, 'ancho', numberValue(event.target.value))} aria-label="Ancho" />
                  <input readOnly={projectReadOnly} type="number" value={item.alto} onChange={(event) => updatePlanItem(item.id, 'alto', numberValue(event.target.value))} aria-label="Alto" />
                  <input readOnly={projectReadOnly} type="number" value={item.fondo} onChange={(event) => updatePlanItem(item.id, 'fondo', numberValue(event.target.value))} aria-label="Fondo" />
                  {!projectReadOnly && <button type="button" className="ghost" onClick={() => removePlanItem(item.id)}><Eraser size={16} /></button>}
                </div>
              ))}
              {!projectReadOnly && <button type="button" className="ghost" onClick={addPlanItem}>Agregar pieza</button>}
            </article>

            <article className="panel plan-preview">
              <div className="actions compact">
                <button type="button" className={planView === '3d' ? '' : 'ghost'} onClick={() => setPlanView('3d')}>3D real</button>
                <button type="button" className={planView === 'svg3d' ? '' : 'ghost'} onClick={() => setPlanView('svg3d')}>SVG 3D</button>
                <button type="button" className={planView === 'svg' ? '' : 'ghost'} onClick={() => setPlanView('svg')}>Plano 2D</button>
              </div>
              <label htmlFor="planRotation">Rotación</label>
              <input id="planRotation" type="range" min="-180" max="180" value={planRotation} onChange={(event) => setPlanRotation(numberValue(event.target.value))} />
              <label htmlFor="planZoom">Zoom</label>
              <input id="planZoom" type="range" min="75" max="125" value={planZoom} onChange={(event) => setPlanZoom(numberValue(event.target.value))} />
              {planView === '3d' ? (
                <PlanCanvas3D
                  data={form}
                  rotation={planRotation}
                  zoom={planZoom}
                  planHelpers={planHelpers}
                  numberValue={numberValue}
                />
              ) : (
                <div
                  className="svg-preview"
                  dangerouslySetInnerHTML={{ __html: planView === 'svg3d' ? PlanEngine.planSvg3d(form, planHelpers) : PlanEngine.planSvg(form, planHelpers) }}
                />
              )}
            </article>
          </section>
        )}

        {false && (
        <section className="panel type-admin">
          <div className="section-head">
            <div>
              <h2>Tipos de trabajo</h2>
              <p>Catálogo interno de tipos por giro.</p>
            </div>
            <button type="button" className="ghost" onClick={addTypeDetail}>Agregar tipo</button>
          </div>
          <div className="table-list">
            {typeDetails.map((item) => (
              <article key={item.id} className="catalog-row">
                <select value={item.giro} onChange={(event) => updateTypeDetail(item.id, 'giro', event.target.value)}>
                  <option>Carpintería</option>
                  <option>Vidriería</option>
                </select>
                <input value={item.tipo} onChange={(event) => updateTypeDetail(item.id, 'tipo', event.target.value)} aria-label="Tipo" />
                <input value={item.descripcion} onChange={(event) => updateTypeDetail(item.id, 'descripcion', event.target.value)} aria-label="Descripción" />
                <button type="button" className="ghost" onClick={() => removeTypeDetail(item.id)}><Eraser size={16} /></button>
              </article>
            ))}
          </div>
        </section>
        )}

        </section>
        <footer className="footer-bar">
          <span>Calidad de datos: {score}/12</span>
          {copied && <strong>{copied}</strong>}
        </footer>
      </section>
        )}
        inspector={(
          <InspectorPanel
            form={form}
            quote={quote}
            dataHealth={dataHealth}
            materials={materials}
            money={money}
            decimal={decimal}
            openPrint={openPrint}
            openWhatsApp={openWhatsApp}
            setActiveSection={setActiveSection}
            receptionSummary={contextualReceptionSummary}
            readOnly={projectReadOnly}
          />
        )}
      />
      </main>
      )}
    </AuthGate>
  );
}

export default App;
