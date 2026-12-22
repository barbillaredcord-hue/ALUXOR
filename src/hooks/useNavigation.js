import { useEffect, useMemo } from 'react';
import {
  Accessibility,
  Archive,
  Calculator,
  ClipboardList,
  DoorOpen,
  FileText,
  ReceiptText,
  Hammer,
  History,
  LayoutDashboard,
  Package,
  Scissors,
  Sparkles,
  Store,
  TableProperties,
  UserCheck,
} from 'lucide-react';

import { canAccessSection } from '../lib/workspace/permissions.js';
export default function useNavigation({
  activeSection,
  setActiveSection,
  currentWorkspaceRole,
  canManageWorkspaceAccess,
  canUseBravoCompanies=false,
  quoteOnly=false,
}) {
  // Aquí moveremos menuItems
const menuItems = useMemo(() => {
  const items = [
    { id: 'inicio', label: 'Inicio', icon: LayoutDashboard },
    { id: 'anuncio', label: 'Anuncio', icon: Package },
    { id: 'cotizador', label: 'Cotizador', icon: Calculator },
    { id: 'cotizador-aluxor', label: 'Cotizador ALUXOR', icon: ReceiptText },
    { id: 'produccion', label: 'Producción', icon: ClipboardList },
    { id: 'compras', label: 'Compras', icon: Store },
    { id: 'recepcion', label: 'Recepción', icon: DoorOpen },
    { id: 'inventario', label: 'Inventario', icon: Archive },
    { id: 'fabricacion', label: 'Fabricación', icon: Hammer },
    { id: 'corte', label: 'Cut Optimizer', icon: Scissors },
    { id: 'catalogo', label: 'Catálogo', icon: TableProperties },
    { id: 'historial', label: 'Historial', icon: History },
    { id: 'textos', label: 'Textos', icon: Sparkles },
    { id: 'ajustes', label: 'Ajustes', icon: Accessibility },
  ].filter((item) => canAccessSection(currentWorkspaceRole, item.id));

  if (canUseBravoCompanies) items.push({id:'empresas-bravo',label:'Empresas BRavo',icon:Store});
  if (canManageWorkspaceAccess && !quoteOnly) {
    items.push({
      id: 'solicitudes-acceso',
      label: 'Solicitudes',
      icon: UserCheck,
    });
  }

  return quoteOnly?items.filter(item=>['empresas-bravo','cotizador','cotizador-aluxor','historial'].includes(item.id)):items;
}, [currentWorkspaceRole, canManageWorkspaceAccess,canUseBravoCompanies,quoteOnly]);

  // Aquí moveremos el useEffect que valida la sección activa
  useEffect(() => {
  const allowed = quoteOnly ? ['cotizador','cotizador-aluxor','historial','empresas-bravo'].includes(activeSection) && (activeSection!=='empresas-bravo'||canUseBravoCompanies) : activeSection==='empresas-bravo'?canUseBravoCompanies:
    activeSection === 'solicitudes-acceso'
      ? canManageWorkspaceAccess
      : canAccessSection(currentWorkspaceRole, activeSection);

  if (currentWorkspaceRole && !allowed) {
    setActiveSection(quoteOnly?'cotizador':'inicio');
  }
}, [
  activeSection,
  canManageWorkspaceAccess,
  canUseBravoCompanies,quoteOnly,
  currentWorkspaceRole,
  setActiveSection,
]);

  return {
    menuItems,
  };
}