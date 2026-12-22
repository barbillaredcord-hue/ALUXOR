# BRavo ERP Bridge — piloto de integración

Este adaptador vive en BRTuNegocio, Configuración → Integraciones, habilitado para propietario/administrador activo del workspace. No requiere migración Supabase ni escritura de datos del ERP. La API local verifica JWT con Supabase, consulta membresía y workspace por RLS, y después consulta BRavo con un código temporal. Nunca usa service_role, un destino configurable por usuario, ni guarda el código en URL, almacenamiento local, configuración o logs.

## Activación después de desplegar esta rama
1. Inicia sesión en BRTuNegocio, entra en Configuración → Integraciones y copia el identificador de tu workspace.
2. En BRavo Business Center inicia sesión con la passkey del proveedor (ALUXOR o BosqueReal). En ERP Bridge, vincula el UUID y genera el código temporal, válido 30 minutos. No lo compartas.
3. Comparte de forma expresa cada proyecto con presupuesto aceptado desde su expediente BRavo. Solo se comparten conceptos, cantidades, importe e identificadores, nunca correo de contacto, mensajes, archivos, datos de cuenta o condiciones adicionales.
4. Pega el código temporal en BRTuNegocio y consulta la bandeja. El proveedor visible debe ser el esperado. La conexión es independiente para cada proveedor, incluso si ambos pertenecen al mismo workspace.
5. Asocia una cotización ERP existente, aceptada, del mismo importe; crea y calcula correctamente el presupuesto en BRTuNegocio si aún no existe. No se crean registros financieros o de producción automáticamente.
6. Cuando exista una orden de producción activa vinculada a esa cotización, publica su estado. El servidor obtiene la orden mediante workspace, cotización y RLS; el navegador no puede elegir un estado ni un importe falso. El avance aparece en el expediente del cliente BRavo sin cambiar etapa comercial ni confirmar entrega.
7. Desconecta o revoca el código desde BRavo. Generar otro invalida el anterior; cambiar de workspace o salir de Integraciones retira el código de memoria.

## Seguridad
El proxy usa exclusivamente la URL pública fija de BRavo y las variables públicas ya existentes `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY`. No añade secretos de servicio. El código de BRavo se transmite por HTTPS al proxy autenticado y permanece temporal en memoria; no se debe pegar en aplicaciones de terceros. El proxy exige Origin HTTPS del mismo host, JWT y membresía owner/admin activa. No reenvía campos arbitrarios ni estados del cliente. Las mutaciones se registran en BRavo, no en Supabase. La bandeja muestra hasta 50 proyectos por página y hasta 100 cotizaciones ERP aceptadas recientes. Si no está la cotización, revisar el historial antes de enlazar. La rama no cambia la base de datos ni el main de BRTuNegocio.

Ejecutar pruebas focalizadas: `node --test scripts/verify-bravo-bridge.cjs`. Las pruebas usan un adaptador simulado de Supabase y BRavo, sin datos reales. Verificar build, configuración de Vercel, roles y un proyecto real supervisado antes de fusionar.

## Fase 08.1: solicitud y cotización
Primero comparte la solicitud vinculada a la cuenta del cliente desde BRavo Business. En Integraciones, con el código temporal de ese proveedor, pulsa Consultar solicitudes para cotizar. Selecciona una cotización guardada del giro correspondiente (Vidriería → ALUXOR, Carpintería → BosqueReal), y confirma la relación. BRavo recibe el concepto y total final como una partida consolidada de cantidad 1, folio, versión, vigencia y condiciones; no recibe costos internos ni datos privados del formulario. Revisa el borrador en BRavo y envíalo expresamente. Después de aceptar el cliente, comparte el expediente; la cotización original se propone para vincularlo si ya está aceptada en ERP. No se modifica la base de Supabase ni se sincroniza la aceptación automáticamente.

## Fase 08.2: vínculo permanente y Empresas BRavo
El apartado independiente Empresas BRavo recupera conexiones desde Neon en cada sesión ERP. Copia el identificador del workspace, genera un código temporal en la cuenta BRavo de la empresa y actívalo una vez. El código se consume; no vuelve a introducirse al recargar ni al cerrar sesión. Se puede desvincular expresamente desde ambos sistemas. No se modifican cotizaciones ni importes de Supabase.

ALUXOR/BosqueReal disfrutan conexiones simultáneas en su workspace privado. Las empresas externas usan un workspace separado por empresa, con acciones de puente solo de cotización y vista del cotizador/historial. Los colaboradores externos deben recibir rol Ventas exclusivamente en su propio workspace y NO pertenecer al workspace privado. La separación real de registros se basa en las políticas RLS existentes de Supabase y la verificación de membresía para cada solicitud; no se cambian roles ni políticas. Una empresa nueva requiere registro explícito, publicación e invitación autorizadas en BRavo, sin alta automática de usuarios ERP.

El servidor ERP firma las solicitudes con una clave Ed25519 sensible de la rama preview; BRavo conserva solo la clave pública. El código de enlace y las firmas no se guardan en el navegador. La clave de producción ERP deberá configurarse y verificarse antes de cualquier futura promoción a main. El presupuesto importado sigue siendo un borrador de partida consolidada que debe confirmarse en BRavo.
