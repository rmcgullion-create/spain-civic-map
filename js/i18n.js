/* Simple ES/EN dictionary. Spanish is the default. */
window.I18N = (() => {
  const dict = {
    es: {
      appName: 'Mapa Cívico',
      searchPlace: 'Buscar ciudad o calle…',
      myLocation: 'Mi ubicación',
      tabEvents: 'Eventos', tabRoute: 'Ruta', tabReport: 'Reportar',
      demonstration: 'Protesta', closure: 'Calle cortada',
      store_open: 'Tienda abierta', store_closed: 'Tienda cerrada',
      disaster: 'Desastre natural', warning: 'Aviso',
      p_demonstration: 'Protestas', p_closure: 'Calles cortadas',
      p_store_open: 'Tiendas abiertas', p_store_closed: 'Tiendas cerradas',
      p_disaster: 'Desastres naturales', p_warning: 'Avisos',
      category: 'Categoría',
      premium: 'Premium', premiumTitle: 'Mapa Cívico Premium', perMonth: '/ mes',
      premiumIntro: 'Apoya el proyecto y ayuda a mantener el mapa en funcionamiento.',
      perk1: 'Apoyas el desarrollo y los costes del servicio',
      perk2: 'Próximamente: alertas en tiempo real para tu zona',
      perk3: 'Próximamente: notificaciones de cortes en tus rutas',
      subscribe: 'Suscribirme', subscribeSoon: 'Disponible pronto',
      manageSub: 'Gestionar mi suscripción',
      premiumNote: 'Pago seguro con PayPal. Cancela cuando quieras.',
      thanks: '¡Gracias por suscribirte!',
      base_dark: 'Oscuro', base_streets: 'Claro',
      timeNow: 'Ahora', timeToday: 'Hoy', timeWeek: 'Próximos 7 días', timeAll: 'Todo',
      demoNotice: 'Datos de demostración. Consulta siempre fuentes oficiales (DGT, ayuntamientos, Delegación del Gobierno).',
      eventCount: (n, total) => `${n} en esta zona del mapa · ${total} en total`,
      noneInView: 'Nada en esta zona del mapa. Aleja o mueve el mapa.',
      liveNotice: (time, hours) => `Datos en vivo · actualizado ${time}. Mundo: terremotos, inundaciones, incendios y ciclones. Europa y EE. UU.: avisos meteorológicos oficiales. España: también carreteras (DGT).` +
        (hours >= 2 ? ` ⚠ Hace ${hours} h que no se actualizan.` : '') +
        ' Protestas y tiendas: solo reportes de usuarios.',
      moreItems: n => `… y ${n} más. Acerca el mapa o usa los filtros.`,
      noEvents: 'No hay eventos para estos filtros.',
      live: 'En curso', userReport: 'Tu reporte',
      from: 'Origen', to: 'Destino', fromPh: 'Dirección o toca el mapa', toPh: 'Dirección o toca el mapa',
      pickOnMap: 'Elegir en el mapa', swap: 'Intercambiar',
      modeCar: '🚗 Coche', modeBike: '🚲 Bici', modeFoot: '🚶 A pie',
      findRoute: 'Buscar ruta segura', searching: 'Buscando rutas…',
      pickFrom: 'Toca el mapa para fijar el origen (toca aquí para cancelar)',
      pickTo: 'Toca el mapa para fijar el destino (toca aquí para cancelar)',
      needEnds: 'Indica origen y destino.',
      routeError: 'No se pudo calcular la ruta. Inténtalo de nuevo.',
      routeOk: 'Sin incidencias', routeBad: n => `${n} incidencia${n === 1 ? '' : 's'}`,
      recommended: 'Recomendada', alternative: 'Alternativa', detour: 'Desvío',
      routeSummary: (ok, total) => ok
        ? `Se ha encontrado una ruta que evita ${total ? 'todas las incidencias' : 'incidencias'}.`
        : 'Ninguna ruta evita todas las incidencias. Se muestra la de menor impacto.',
      considered: 'Teniendo en cuenta eventos activos durante las próximas 3 horas.',
      reportHint: 'Toca el mapa para situar el punto. Para una calle cortada, toca varios puntos a lo largo de la calle.',
      title: 'Título', description: 'Descripción', start: 'Inicio', end: 'Fin',
      clearPoints: 'Borrar puntos', save: 'Guardar',
      localOnly: 'Los reportes se guardan solo en este dispositivo.',
      pointsNone: 'Aún no hay puntos en el mapa.',
      points: n => `${n} punto${n === 1 ? '' : 's'} seleccionado${n === 1 ? '' : 's'}.`,
      needPoints: t => t === 'closure' ? 'Un corte necesita al menos 2 puntos.' : 'Toca el mapa para situar el punto.',
      badDates: 'La hora de fin debe ser posterior al inicio.',
      saved: 'Reporte guardado.', deleted: 'Reporte eliminado.', del: 'Eliminar',
      geoError: 'No se pudo obtener tu ubicación.',
      notFound: 'Sin resultados.',
      march: 'Recorrido de la marcha', until: 'hasta',
      myPos: 'Mi ubicación',
    },
    en: {
      appName: 'Civic Map',
      searchPlace: 'Search city or street…',
      myLocation: 'My location',
      tabEvents: 'Events', tabRoute: 'Route', tabReport: 'Report',
      demonstration: 'Protest', closure: 'Blocked road',
      store_open: 'Open store', store_closed: 'Closed store',
      disaster: 'Natural disaster', warning: 'Warning',
      p_demonstration: 'Protests', p_closure: 'Blocked roads',
      p_store_open: 'Open stores', p_store_closed: 'Closed stores',
      p_disaster: 'Natural disasters', p_warning: 'Warnings',
      category: 'Category',
      premium: 'Premium', premiumTitle: 'Civic Map Premium', perMonth: '/ month',
      premiumIntro: 'Support the project and help keep the map running.',
      perk1: 'You support development and running costs',
      perk2: 'Coming soon: real-time alerts for your area',
      perk3: 'Coming soon: notifications about closures on your routes',
      subscribe: 'Subscribe', subscribeSoon: 'Available soon',
      manageSub: 'Manage my subscription',
      premiumNote: 'Secure payment with PayPal. Cancel any time.',
      thanks: 'Thank you for subscribing!',
      base_dark: 'Dark', base_streets: 'Light',
      timeNow: 'Now', timeToday: 'Today', timeWeek: 'Next 7 days', timeAll: 'All',
      demoNotice: 'Demo data. Always check official sources (DGT, city councils, Government Delegation).',
      eventCount: (n, total) => `${n} in this map area · ${total} in total`,
      noneInView: 'Nothing in this map area. Zoom out or move the map.',
      liveNotice: (time, hours) => `Live data · updated ${time}. World: earthquakes, floods, wildfires and cyclones. Europe and USA: official weather warnings. Spain: roads too (DGT).` +
        (hours >= 2 ? ` ⚠ Not refreshed for ${hours} h.` : '') +
        ' Protests and stores: user reports only.',
      moreItems: n => `… and ${n} more. Zoom the map or use the filters.`,
      noEvents: 'No events match these filters.',
      live: 'Live', userReport: 'Your report',
      from: 'From', to: 'To', fromPh: 'Address or tap the map', toPh: 'Address or tap the map',
      pickOnMap: 'Pick on map', swap: 'Swap',
      modeCar: '🚗 Car', modeBike: '🚲 Bike', modeFoot: '🚶 Walk',
      findRoute: 'Find safe route', searching: 'Finding routes…',
      pickFrom: 'Tap the map to set the start (tap here to cancel)',
      pickTo: 'Tap the map to set the destination (tap here to cancel)',
      needEnds: 'Set both start and destination.',
      routeError: 'Could not calculate the route. Please try again.',
      routeOk: 'Clear', routeBad: n => `${n} conflict${n === 1 ? '' : 's'}`,
      recommended: 'Recommended', alternative: 'Alternative', detour: 'Detour',
      routeSummary: (ok) => ok
        ? 'Found a route that avoids all disruptions.'
        : 'No route avoids every disruption. Showing the least affected one.',
      considered: 'Considering events active within the next 3 hours.',
      reportHint: 'Tap the map to place the point. For a blocked road, tap several points along the street.',
      title: 'Title', description: 'Description', start: 'Start', end: 'End',
      clearPoints: 'Clear points', save: 'Save',
      localOnly: 'Reports are stored on this device only.',
      pointsNone: 'No points on the map yet.',
      points: n => `${n} point${n === 1 ? '' : 's'} selected.`,
      needPoints: t => t === 'closure' ? 'A blocked road needs at least 2 points.' : 'Tap the map to place the point.',
      badDates: 'End time must be after start time.',
      saved: 'Report saved.', deleted: 'Report deleted.', del: 'Delete',
      geoError: 'Could not get your location.',
      notFound: 'No results.',
      march: 'March route', until: 'until',
      myPos: 'My location',
    },
  };

  let lang = 'es';
  try {
    lang = localStorage.getItem('lang') || (navigator.language || 'es').slice(0, 2);
  } catch (_) { /* storage unavailable */ }
  if (!dict[lang]) lang = 'es';

  function t(key, ...args) {
    const v = dict[lang][key] ?? dict.es[key] ?? key;
    return typeof v === 'function' ? v(...args) : v;
  }

  function apply(root = document) {
    document.documentElement.lang = lang;
    root.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
    root.querySelectorAll('[data-i18n-placeholder]').forEach(el => { el.placeholder = t(el.dataset.i18nPlaceholder); });
    root.querySelectorAll('[data-i18n-title]').forEach(el => {
      el.title = t(el.dataset.i18nTitle);
      el.setAttribute('aria-label', el.title);
    });
  }

  function setLang(l) {
    lang = l;
    try { localStorage.setItem('lang', l); } catch (_) { /* ignore */ }
    apply();
  }

  return { t, apply, setLang, get lang() { return lang; } };
})();
