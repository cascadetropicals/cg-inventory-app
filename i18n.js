// Spanish first (workers), English second.
const T = {
  es: {
    tagline: 'Conteos de inventario del equipo del invernadero', whoWorking: '¿Quién está trabajando?', chooseName: 'Elige tu nombre…', cont: 'Continuar',
    signedInAs: n => `Sesión iniciada como ${n}`, langSwitch: 'Idioma: Español → English', refreshNow: 'Actualizar ahora', search: 'Buscar', menuTitle: 'Menú',
    stSaved: 'Guardado', stSaving: 'Guardando…', stErr: 'Problema – toca para reintentar', stOffline: 'Sin conexión – toca para reintentar', all2: 'Todos', pickFirst: 'Primero elige tu nombre, luego entra con Google.',
    appName: 'Inventario CG', demo: 'DEMO: datos de prueba. Nada se guarda en las hojas.',
    pickName: 'Toca tu nombre', pickNameHint: 'Elige quién eres para empezar.', continueDemo: 'Continuar con Google (demo)',
    isThis: '¿Eres tú?', switchUser: 'Cambiar de usuario', signOut: 'Salir',
    tabCount: 'Conteo', tabInvAudit: 'Auditoría', tabPlug: 'Plugs', tabPlugAudit: 'Aud. plugs', tabLabel: 'Etiquetas',
    menu: 'Menú', recent: 'Plantaciones recientes', language: 'Idioma', theme: 'Tema', themeAuto: 'Automático', themeLight: 'Claro', themeDark: 'Oscuro',
    upc: 'Escanear UPC / Scan UPC', plant: 'Elegir planta / Choose plant', item: 'Elegir artículo / Choose item',
    qty: 'Cantidad / Qty', qtyPlug: 'Cantidad de plantas / Enter plug Qty (cuenta plugs, no flats)',
    greenhouse: 'Casa / Greenhouse', size: 'Tamaño / Size', notes: 'Notas / Notes', onHand: 'Cantidad actual / Current Qty on Hand',
    save: 'Guardar', saved: 'Guardado', savedSub: 'Conteo registrado', chooseOne: 'Elige…',
    errPlant: 'Elige una planta de la lista.', errQty: 'Escribe una cantidad (0 o más).', errPlantNo: 'Esta planta no tiene número de planta; el conteo no se procesaría.',
    errChanged: 'Esta fila cambió. Se recargó la lista, toca otra vez.', errOffline: 'Sin conexión. Intenta de nuevo.',
    fNot45: 'Sin contar + plantar 45 días', f2: '2in', f4: '4in', f6: '6in', fNeg: 'Qty negativa',
    shown: 'de', rows: 'filas', noRows: 'No hay filas con estos filtros.',
    lastCount: 'Último conteo', lastPlant: 'Última plantación', startQty: 'Qty inicial', qtyAvail: 'Disponible', avail2: 'Disp. 2+ sem', code: 'Código', never: 'nunca',
    setZeroQ: n => `¿Poner Qty OH de ${n} en 0?`, setZeroPlugQ: n => `¿Poner Qty OH de ${n} en 0?`, yes: 'Sí', no: 'Cancelar',
    rpSize: 'Tamaño', rpLoc: 'Casa', all: 'Todos', planted: 'Plantado', counted: 'Contado', by: 'por',
    useQ: (q, p, l, f) => `¿Registrar conteo de ${q} plantas${f ? ' (' + f + ' flats)' : ''} de ${p} en ${l}?`,
    zeroNote: 'Qty OH puesto en 0', today: 'hoy', back: 'Volver', loading: 'Cargando…', flats: 'flats',
    yesMe: 'Sí, soy yo', signingIn: 'Entrando…', errLogin: 'No se pudo iniciar sesión. Intenta de nuevo.', errName: 'Ese nombre no está en la lista.',
    errBusy: 'El sistema está ocupado. Intenta en unos segundos.', errGeneric: 'Algo salió mal. Intenta de nuevo.', testSignin: 'Entrar (prueba local)', noNames: 'No se pudo cargar la lista de nombres.'
  },
  en: {
    tagline: 'Inventory counts for the greenhouse team', whoWorking: 'Who is working?', chooseName: 'Choose your name…', cont: 'Continue',
    signedInAs: n => `Signed in as ${n}`, langSwitch: 'Language: English → Español', refreshNow: 'Refresh now', search: 'Search', menuTitle: 'Menu',
    stSaved: 'Saved', stSaving: 'Saving…', stErr: 'Problem – tap to retry', stOffline: 'Offline – tap to retry', all2: 'All', pickFirst: 'Choose your name first, then sign in with Google.',
    appName: 'CG Inventory', demo: 'DEMO: test data. Nothing is saved to the sheets.',
    pickName: 'Tap your name', pickNameHint: 'Choose who you are to start.', continueDemo: 'Continue with Google (demo)',
    isThis: 'Is this you?', switchUser: 'Switch user', signOut: 'Sign out',
    tabCount: 'Counting', tabInvAudit: 'Inv Audit', tabPlug: 'Plugs', tabPlugAudit: 'Plug Audit', tabLabel: 'Labels',
    menu: 'Menu', recent: 'Recent Plantings', language: 'Language', theme: 'Theme', themeAuto: 'Automatic', themeLight: 'Light', themeDark: 'Dark',
    upc: 'Scan UPC', plant: 'Choose plant', item: 'Choose item',
    qty: 'Qty', qtyPlug: 'Enter plug Qty (count plugs, no flats)',
    greenhouse: 'Greenhouse', size: 'Size', notes: 'Notes', onHand: 'Current Qty on Hand',
    save: 'Save', saved: 'Saved', savedSub: 'Count recorded', chooseOne: 'Choose…',
    errPlant: 'Choose a plant from the list.', errQty: 'Enter a quantity (0 or more).', errPlantNo: 'This plant has no plant number; the count would not be processed.',
    errChanged: 'This row changed. The list was reloaded, tap again.', errOffline: 'No connection. Try again.',
    fNot45: 'Not counted + planted 45 days', f2: '2in', f4: '4in', f6: '6in', fNeg: 'Negative Qty OH',
    shown: 'of', rows: 'rows', noRows: 'No rows match these filters.',
    lastCount: 'Last count', lastPlant: 'Last planting', startQty: 'Start qty', qtyAvail: 'Qty avail', avail2: '2wks+ avail', code: 'Code', never: 'never',
    setZeroQ: n => `Set Qty OH for ${n} to 0?`, setZeroPlugQ: n => `Set Qty OH for ${n} to 0?`, yes: 'Yes', no: 'Cancel',
    rpSize: 'Size', rpLoc: 'Location', all: 'All', planted: 'Planted', counted: 'Counted', by: 'by',
    useQ: (q, p, l, f) => `Record a count of ${q} plants${f ? ' (' + f + ' flats)' : ''} of ${p} in ${l}?`,
    zeroNote: 'Qty OH set to 0', today: 'today', back: 'Back', loading: 'Loading…', flats: 'flats',
    yesMe: "Yes, that's me", signingIn: 'Signing in…', errLogin: 'Sign-in failed. Please try again.', errName: 'That name is not on the list.',
    errBusy: 'The system is busy. Try again in a few seconds.', errGeneric: 'Something went wrong. Please try again.', testSignin: 'Sign in (local test)', noNames: 'Could not load the list of names.'
  }
};
let lang = 'es';
export const setLang = l => { lang = T[l] ? l : 'es'; document.documentElement.lang = lang; };
export const getLang = () => lang;
export const t = (k, ...a) => { const v = T[lang][k] ?? T.es[k] ?? k; return typeof v === 'function' ? v(...a) : v; };
