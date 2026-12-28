// v2026-12-24e — mail envio: orden productos-cliente-instructivo, link correcto a Ventas

function run() {
  testMailEnvioDomicilio();
}

// Script Properties requeridas (Proyecto 1 — retiro_qr + checkStock):
//   TN_API_TOKEN     → token de TiendaNube
//   TN_CLIENT_ID     → App ID de la app en partners.tiendanube.com
//   TN_CLIENT_SECRET → Client Secret de la app en partners.tiendanube.com
//   QR_SECRET        → secret para firma de QRs (cualquier texto largo)
//   VENTAS_SHEET_ID  → ID del Google Sheet de Ventas
//   ENVIA_TOKEN      → Bearer token de Envia.com (sandbox o produccion)
//   ENVIA_ORIGEN     → JSON con direccion de origen: {"name":"...","street":"...","number":"...","city":"...","state":"Córdoba","country":"AR","postalCode":"5000","phone":"..."}
//   PEDIDOS_SHEET_ID → ID del Google Sheet de Pedidos/ConfigStock
var _P = PropertiesService.getScriptProperties();
var CONFIG = {
  STORE_ID:        '7396246',
  API_TOKEN:       _P.getProperty('TN_API_TOKEN'),
  SECRET:          _P.getProperty('QR_SECRET'),
  TIENDA_NOMBRE:   'Diente de León',
  STAFF_TOKEN:     'test',
  VENTAS_SHEET_ID:       _P.getProperty('VENTAS_SHEET_ID'),
  BD_COMPRADORES_ID:     '1qsq48RpQbOYpbMp_qZRClrlJrMQ7JkgCEo_I5LS5hWk',
  PEDIDOS_SHEET_ID:      '1NmjnYWllrXrFpJI8GYJOjkGz90lPtvvDi0IQEYZl7-I',
  CAJA_SHEET_ID:         '1i7CKHnL7Y5jgLZ87GZLMacfZmG4PsrWddZ_bQBQqMHo',
  // URL de producción del deployment — ScriptApp.getService().getUrl() devuelve /dev desde el editor
  GAS_URL: 'https://script.google.com/macros/s/AKfycbwt8mRYjjFZtsmFPw0JYcMpCkZcOt9J7ALFVkPByqQ8NM2NvCaYF1onagU_ag0a2ziksg/exec',

  // Tasas de costo de procesamiento por método de pago (TiendaNube no las expone en la API)
  // Actualizar aquí cuando cambien las tarifas
  GATEWAY_FEES: {
    'wire_transfer': 0.011979,  // Transferencia bancaria Pago Nube: 0.99% + IVA 21% — Essential Plan desde 17/11/2026
    'credit_card':   0.034485,  // Tarjeta crédito/débito/MODO: 2.85% + IVA 21% — Essential Plan desde 17/11/2026
    'debit_card':    0.034485,
    'modo':          0.034485,
  },

  // Datos de pago por proveedor (alias/CBU para transferencia)
  // Clave = nombre de marca en TiendaNube (uppercase) o nombre del proveedor
  ALIAS_PAGO: {
    'YEMARI':             { alias: 'Yerba.yemari',        titular: 'Claudio Daniel Avila Moyano', banco: 'Mercado Pago', cbu: '00000031000040988897724' },
    'LA YAYA':            { alias: 'MUNDO.TACO.LANA',     titular: 'Mariela Isabel Conci', banco: 'Banco Galicia', cbu: '0070362630004011663770' },
    'PARAISA':            { alias: 'Paraisabiocosmetica',  titular: '',                    banco: '',              cbu: '' },
    'CABALLO NEGRO':      { alias: 'TOPE.POROTO.RUBIO',    titular: 'Gabriel Alejandro Michalec', banco: '', cbu: '2850006540094869600518' },
    'GUARDIANES COLMENA': { alias: '',                      titular: 'Alejandro Sánchez Penak', banco: 'Mercado Pago', cbu: '0000003100017116879020' },
    'EL MAITEN':          { alias: 'El.maiten2025',          titular: '',                    banco: '',              cbu: '' },
    'ODDIS':              { alias: '',                      titular: 'Rece SA',             banco: 'Mercado Pago',  cbu: '0000003100008850705997' },
    'NAZARENO':           { alias: 'Lapaz293',              titular: 'Franco Alini (intermediario)', banco: '', cbu: '' },
    'GROEN':              { alias: '',                      titular: 'Daniel Elías González', banco: 'Banco Santander Río', cbu: '0720242388000036973204' },
    'MIX Y FRUTOS SECOS': { alias: '',                      titular: '',                    banco: '',              cbu: '' }
  },

  // Tel de Inés para WhatsApp de "Solicitar Pago"
  INES_TEL: '5493512112050',

  // Nombres que aparecen en el dropdown de confirmación de entrega QR
  // IDs de productos digitales (no requieren envío físico ni QR)
  // Agregar acá cada nuevo producto digital creado en TiendaNube
  DIGITAL_PRODUCT_IDS: ['371016918'],

  // Mercado Pago — ventas presenciales
  MP_ACCESS_TOKEN: _P.getProperty('MP_ACCESS_TOKEN'),
  VENTA_PRESENCIAL_URL: 'https://escuela-dandelion.github.io/Comision-Recursos/venta-presencial.html',

  STAFF_NAMES: [
    'Yuliana.Longhi',
    'Amanda.Benedi',
    'Ines.Robertson',
    'Delfina.Salvetti',
    'Dolo.Dominguez',
    'Gaby.Dominguez',
    'Juan.Diaz',
    'Karina',
    'Monica.Chesta',
    'Paola',
    'Pia',
    'Sabi',
    'Yana',
    'Elina',
    'Claudio',
    'Ines.Vasquez'
  ]

};

var LOGO_B64 = "https://escuela-dandelion.github.io/Comision-Recursos/Logo_Diente_de_Leon.png";

// ═══════════════════════════════════════════════════════════
//  PUNTO DE RETIRO — Tiendanube + QR automático
// ═══════════════════════════════════════════════════════════


// ──────────────────────────────────────────────────────────
// ENTRY POINTS
// ──────────────────────────────────────────────────────────

function doPost(e) {
  try {
    var body   = JSON.parse(e.postData.contents);
    var action = body.action || '';

    // Webhook de Mercado Pago — no tiene campo action ni event
    if (body.type === 'payment' && body.data && body.data.id) {
      _handleMPWebhook(String(body.data.id));
      return ContentService.createTextOutput('OK');
    }

    if (action === 'update_producto') {
      var res = apiUpdateProducto(body.email || '', body.producto_id || '', body.nombre, body.descripcion);
      return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
    }
    if (action === 'update_variante') {
      var res = apiUpdateVariante(body.email || '', body.producto_id || '', body.variante_id || '', body.precio, body.precio_promo, body.costo, body.stock, body.weight, body.width, body.height, body.depth, body.visible);
      return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
    }
    if (action === 'update_imagen') {
      var res = apiUpdateImagen(body.email || '', body.producto_id || '', body.base64 || '', body.mime_type || 'image/jpeg');
      return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
    }
    if (action === 'update_imagen_variante') {
      var res = apiUpdateImagenVariante(body.email || '', body.producto_id || '', body.variante_id || '', body.imagen_id_antiguo || '', body.base64 || '', body.mime_type || 'image/jpeg');
      return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
    }
    if (action === 'auditLog') {
      try {
        var aEmail  = body.email  || '';
        var aCampo  = body.campo  || '';
        var aAntes  = body.antes  || '';
        var aDespues = body.despues || '';
        registrarAuditLog(aEmail, body.recurso || '', body.id || '', aCampo, aAntes, aDespues);
        if (aCampo === 'precio' || aCampo === 'precio_promo' || aCampo === 'costo') {
          _enviarMailCambioPrecioAudit(aEmail, body.recurso || '', body.id || '', aCampo, aAntes, aDespues);
        }
      } catch(err) { Logger.log('auditLog doPost error: ' + err); }
      return ContentService.createTextOutput(JSON.stringify({ ok: true })).setMimeType(ContentService.MimeType.JSON);
    }
    if (action === 'actualizarStockRemito') {
      try {
        var res = _actualizarStockRemito(body.email || '', body.norden || '', body.items || []);
        return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
      } catch(err) {
        return ContentService.createTextOutput(JSON.stringify({ ok: false, error: String(err) })).setMimeType(ContentService.MimeType.JSON);
      }
    }
    if (action === 'reprocesarAporte') {
      try {
        var res = apiReprocesarAporte(body.email || '', body.ordenes || []);
        return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
      } catch(err) {
        return ContentService.createTextOutput(JSON.stringify({ ok: false, error: String(err) })).setMimeType(ContentService.MimeType.JSON);
      }
    }
    if (action === 'establecerStockConsesion') {
      try {
        var res = _establecerStockConsesion(body.email || '', body.norden || '', body.items || []);
        return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
      } catch(err) {
        return ContentService.createTextOutput(JSON.stringify({ ok: false, error: String(err) })).setMimeType(ContentService.MimeType.JSON);
      }
    }
    if (action === 'generarEtiquetaEnvia') {
      try {
        var resultado = generarEtiquetaEnvia(body);
        return ContentService.createTextOutput(JSON.stringify(resultado)).setMimeType(ContentService.MimeType.JSON);
      } catch(err) {
        return ContentService.createTextOutput(JSON.stringify({ ok: false, error: String(err) })).setMimeType(ContentService.MimeType.JSON);
      }
    }
    if (action === 'cancelarEtiquetaEnvia') {
      try {
        var resultado = cancelarEtiquetaEnvia(body);
        return ContentService.createTextOutput(JSON.stringify(resultado)).setMimeType(ContentService.MimeType.JSON);
      } catch(err) {
        return ContentService.createTextOutput(JSON.stringify({ ok: false, error: String(err) })).setMimeType(ContentService.MimeType.JSON);
      }
    }
    if (action === 'solicitarColectaEnvia') {
      try {
        var resultado = solicitarColectaEnvia(body);
        return ContentService.createTextOutput(JSON.stringify(resultado)).setMimeType(ContentService.MimeType.JSON);
      } catch(err) {
        return ContentService.createTextOutput(JSON.stringify({ ok: false, error: String(err) })).setMimeType(ContentService.MimeType.JSON);
      }
    }
    if (action === 'adjuntarEtiqueta') {
      try {
        return ContentService.createTextOutput(JSON.stringify(adjuntarEtiqueta(body))).setMimeType(ContentService.MimeType.JSON);
      } catch(err) {
        return ContentService.createTextOutput(JSON.stringify({ ok: false, error: String(err) })).setMimeType(ContentService.MimeType.JSON);
      }
    }
    if (action === 'eliminarEtiqueta') {
      try {
        return ContentService.createTextOutput(JSON.stringify(eliminarEtiqueta(body))).setMimeType(ContentService.MimeType.JSON);
      } catch(err) {
        return ContentService.createTextOutput(JSON.stringify({ ok: false, error: String(err) })).setMimeType(ContentService.MimeType.JSON);
      }
    }

    // Webhook de TiendaNube
    var evento  = body.event || '';
    var orderId = String(body.id);
    if (evento === 'order/paid' || evento === 'order/updated') {
      var order = fetchOrder(orderId);
      if (order && order.payment_status === 'paid') {
        if (_esEnvioADomicilio(order) && !_envioYaNotificado(orderId)) {
          _marcarEnvioNotificado(orderId);
          procesarOrdenConEnvio(order);
        }
      }
      if (order && order.payment_status === 'paid' && !yaFueEnviado(orderId)) {
        var partes = separarProductos(order);
        if (partes.digitales.length > 0) {
          registrarEnDigitales(order, partes.digitales);
        }
        if (partes.fisicos.length > 0) {
          var ordenFisica = JSON.parse(JSON.stringify(order));
          ordenFisica.products = partes.fisicos;
          procesarPedido(ordenFisica);
        } else {
          Logger.log('Orden #' + order.number + ' es solo digital — sin QR.');
        }
      }
    }
    if (evento === 'product/updated') {
      procesarWebhookProducto(String(body.id));
    }
    return ContentService.createTextOutput('OK');
  } catch(err) {
    Logger.log('doPost error: ' + err);
    return ContentService.createTextOutput('error');
  }
}

// Detecta si un producto del line item de la orden es digital.
// Solo usa la lista explícita — ausencia de peso/dimensiones no implica digital.
function esProductoDigital(p) {
  return CONFIG.DIGITAL_PRODUCT_IDS.indexOf(String(p.product_id)) !== -1;
}

// Separa productos físicos y digitales de una orden.
// Retorna { fisicos: [...], digitales: [...] }
function separarProductos(order) {
  var fisicos   = [];
  var digitales = [];
  (order.products || []).forEach(function(p) {
    if (esProductoDigital(p)) digitales.push(p);
    else fisicos.push(p);
  });
  return { fisicos: fisicos, digitales: digitales };
}

function getDigitalesSheet() {
  var ss    = SpreadsheetApp.openById(CONFIG.VENTAS_SHEET_ID);
  var sheet = ss.getSheetByName('Digitales');
  if (!sheet) {
    sheet = ss.insertSheet('Digitales');
    sheet.appendRow(['Fecha','Pedido #','ID Interno','Nombre','Email','Producto','SKU','Cantidad','Precio Unit.','Total Línea','Total Pedido','Método Pago']);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, 12).setFontWeight('bold');
  }
  return sheet;
}

function yaFueRegistradoDigital(orderId) {
  var ss    = SpreadsheetApp.openById(CONFIG.VENTAS_SHEET_ID);
  var sheet = ss.getSheetByName('Digitales');
  if (!sheet) return false;
  var data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][2]) === String(orderId)) return true;
  }
  return false;
}

function registrarEnDigitales(order, productosDigitales) {
  if (yaFueRegistradoDigital(order.id)) {
    Logger.log('Digitales: pedido #' + order.number + ' ya registrado, se omite.');
    return;
  }
  try {
    var sheet  = getDigitalesSheet();
    var fecha  = order.created_at ? new Date(order.created_at) : new Date();
    var paymentMethod = (order.payment_details && order.payment_details.method) || '';
    // Agrupar por variante para consolidar si compran N unidades del mismo producto
    var agrupados = {};
    productosDigitales.forEach(function(p) {
      var key = String(p.product_id || '') + '_' + String(p.variant_id || '') + '_' + String(p.sku || '');
      if (agrupados[key]) {
        agrupados[key].qty += (p.quantity || 1);
      } else {
        var nombre = (typeof p.name === 'object')
          ? (p.name.es || p.name.pt || Object.values(p.name)[0] || '')
          : (p.name || '');
        agrupados[key] = { nombre: nombre, sku: p.sku || '', qty: p.quantity || 1, precioUnit: parseFloat(p.price || 0) };
      }
    });
    Object.keys(agrupados).forEach(function(key) {
      var g = agrupados[key];
      sheet.appendRow([
        fecha,
        order.number,
        String(order.id),
        order.contact_name  || '',
        order.contact_email || '',
        g.nombre,
        g.sku,
        g.qty,
        g.precioUnit,
        g.precioUnit * g.qty,
        parseFloat(order.total || 0),
        paymentMethod
      ]);
    });
    Logger.log('Digitales: ' + Object.keys(agrupados).length + ' fila(s) para pedido #' + order.number);
  } catch(err) {
    Logger.log('Error registrarEnDigitales: ' + err);
  }
}

function doGet(e) {
  try {
    return doGetInterno(e);
  } catch(err) {
    Logger.log('doGet error: ' + err + ' | stack: ' + err.stack);
    return HtmlService.createHtmlOutput(
      '<div style="font-family:sans-serif;padding:24px;color:red">' +
      '<strong>Error:</strong> ' + err.message + '</div>'
    );
  }
}

function doGetInterno(e) {
  if (e.parameter.code) return _handleTiendaNubeOAuth(e.parameter.code);

  var action    = e.parameter.action    || '';
  var orderId   = e.parameter.id        || '';
  var token     = e.parameter.token     || '';
  var pass      = e.parameter.pass      || '';
  var staffName = e.parameter.staff     || '';
  var entregado = e.parameter.entregado || '';

  if (action === 'version') {
    return ContentService.createTextOutput('v2026-10-23b-alarma');
  }

  if (action === 'portal') {
    if (pass !== CONFIG.STAFF_TOKEN) {
      return HtmlService.createHtmlOutput('<p style="font-family:sans-serif;padding:24px;color:red">Acceso no autorizado.</p>');
    }
    return paginaPortalStaff(entregado === '1');
  }

  // Endpoint JSON para verificación de PIN desde el cliente (AJAX)
  if (action === 'api_entregar') {
    var notasParam   = e.parameter.notas   || '';
    var emailParam   = e.parameter.email   || '';
    var parcialParam = e.parameter.parcial === '1';
    var resultado = apiEntregar(orderId, staffName, pass, token, notasParam, emailParam, parcialParam);
    return ContentService
      .createTextOutput(JSON.stringify(resultado))
      .setMimeType(ContentService.MimeType.JSON);
  }

  // Entrega directa desde el portal (admin, sin QR) — muestra el formulario de PIN
  if (action === 'entregar_admin') {
    if (pass !== CONFIG.STAFF_TOKEN) {
      return HtmlService.createHtmlOutput('<p style="font-family:sans-serif;padding:24px;color:red">Acceso no autorizado.</p>');
    }
    return paginaConfirmar(orderId, generarToken(orderId), null, pass);
  }

  if (action === 'addNotasRetiro') {
    var ordId  = e.parameter.id    || '';
    var notas  = e.parameter.notas || '';
    var sheet  = getSheet();
    var data   = sheet.getDataRange().getValues();
    for (var i = 1; i < data.length; i++) {
      if (String(data[i][0]) === String(ordId)) {
        sheet.getRange(i + 1, 10).setValue(notas);
        _invalidarCacheRetiros();
        return ContentService.createTextOutput(JSON.stringify({ ok: true })).setMimeType(ContentService.MimeType.JSON);
      }
    }
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'Pedido no encontrado' })).setMimeType(ContentService.MimeType.JSON);
  }

  if (action === 'getRetiros') {
    var estadoFiltro = e.parameter.estado || '';
    var diasFiltro   = parseInt(e.parameter.dias || '0');
    var emailFiltro  = (e.parameter.email || '').toLowerCase().trim();
    var retiros = getRetirosData(estadoFiltro, diasFiltro);
    if (emailFiltro) {
      var userFGP = AUTH_EMAILS[emailFiltro];
      if (userFGP && (userFGP.role === 'FGP' || userFGP.role === 'FGP_EXT') && Array.isArray(userFGP.proveedores) && userFGP.proveedores.length > 0) {
        var proveedoresFGP = userFGP.proveedores.map(function(p){ return p.toLowerCase(); });
        retiros = retiros.filter(function(r) {
          return (r.proveedores || []).some(function(p) {
            return proveedoresFGP.indexOf(p.toLowerCase()) !== -1;
          });
        });
      }
    }
    return ContentService.createTextOutput(JSON.stringify({ ok: true, retiros: retiros }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  if (action === 'enviarContacto') {
    var authEmail = (e.parameter.auth_email || '').toLowerCase().trim();
    var user = AUTH_EMAILS[authEmail];
    if (!user) return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'No autorizado' })).setMimeType(ContentService.MimeType.JSON);
    var res = apiEnviarContacto(
      e.parameter.destinatario || '',
      e.parameter.asunto       || '',
      e.parameter.mensaje      || '',
      e.parameter.cc           || ''
    );
    return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
  }

  if (action === 'api_auth') {
    var res = apiAuthEmail(e.parameter.email || '');
    return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
  }

  if (action === 'api_dashboard') {
    var res = apiDashboard(e.parameter.email || '');
    return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
  }

  if (action === 'api_aportes') {
    var res = apiAportes();
    return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
  }

  if (action === 'api_digitales') {
    var res = apiDigitales(e.parameter.email || '');
    return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
  }

  if (action === 'api_productos') {
    var res = apiProductos(e.parameter.email || '');
    return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
  }

  if (action === 'getOrderEnvioData') {
    var res = getOrderEnvioData(e.parameter.orderId || '');
    return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
  }

  if (action === 'update_producto') {
    var res = apiUpdateProducto(e.parameter.email || '', e.parameter.producto_id || '', e.parameter.nombre, e.parameter.descripcion);
    return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
  }

  if (action === 'update_variante') {
    var res = apiUpdateVariante(e.parameter.email || '', e.parameter.producto_id || '', e.parameter.variante_id || '', e.parameter.precio, e.parameter.precio_promo, e.parameter.costo, e.parameter.stock, e.parameter.weight, e.parameter.width, e.parameter.height, e.parameter.depth, e.parameter.visible);
    return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
  }

  if (action === 'delete_imagen') {
    var res = apiDeleteImagen(e.parameter.email || '', e.parameter.producto_id || '', e.parameter.imagen_id || '');
    return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
  }

  if (action === 'update_stock_ubicaciones') {
    var res = apiUpdateStockUbicaciones(
      e.parameter.email        || '',
      e.parameter.producto_id  || '',
      e.parameter.variante_id  || '',
      e.parameter.nombre_variante || '',
      e.parameter.stock_p,
      e.parameter.stock_s,
      e.parameter.stock_total_anterior
    );
    return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
  }

  if (action === 'saveStockOverride') {
    try {
      var clave        = e.parameter.clave || '';
      var nomVar       = e.parameter.nombre_variante || '';
      var umbralV      = (e.parameter.umbral !== undefined && e.parameter.umbral !== '') ? parseInt(e.parameter.umbral) : null;
      var pisoV        = (e.parameter.piso   !== undefined && e.parameter.piso   !== '') ? parseInt(e.parameter.piso)   : null;
      var alarmaActiva = e.parameter.alarmaActivada !== '0';
      var ss2  = SpreadsheetApp.openById(CONFIG_STOCK.SHEET_ID);
      var sh2  = ss2.getSheetByName('ConfigStock');
      if (!sh2) { sh2 = ss2.insertSheet('ConfigStock'); sh2.appendRow(['Clave','Nombre','Umbral Override','Piso Override','Stock Primario','Stock Secundario','Alarma Activada']); }
      var dat2      = sh2.getDataRange().getValues();
      var matchRows = [];
      var exStockP  = '';
      var exStockS  = '';
      for (var k = 1; k < dat2.length; k++) {
        if (String(dat2[k][0]).trim() === clave) {
          matchRows.push(k);
          if (dat2[k][4] !== '' && dat2[k][4] !== null && dat2[k][4] !== undefined) exStockP = dat2[k][4];
          if (dat2[k][5] !== '' && dat2[k][5] !== null && dat2[k][5] !== undefined) exStockS = dat2[k][5];
        }
      }
      var newRow = [clave, nomVar, umbralV !== null ? umbralV : '', pisoV !== null ? pisoV : '', exStockP, exStockS, alarmaActiva];
      if (matchRows.length === 0) {
        sh2.appendRow(newRow);
      } else {
        // Escribir en la ÚLTIMA fila (leerOverridesStock itera de arriba a abajo y la última gana)
        var lastK = matchRows[matchRows.length - 1];
        sh2.getRange(lastK + 1, 1, 1, 7).setValues([newRow]);
        // Eliminar filas duplicadas en orden inverso para no alterar índices
        for (var d = matchRows.length - 2; d >= 0; d--) {
          sh2.deleteRow(matchRows[d] + 1);
        }
      }
      _invalidarCacheProductos(e.parameter.email || '');
      return ContentService.createTextOutput(JSON.stringify({ ok: true })).setMimeType(ContentService.MimeType.JSON);
    } catch(err2) {
      return ContentService.createTextOutput(JSON.stringify({ ok: false, error: String(err2) })).setMimeType(ContentService.MimeType.JSON);
    }
  }

  if (action === 'toggle_publicado') {
    var res = apiTogglePublicado(
      e.parameter.email       || '',
      e.parameter.producto_id || '',
      e.parameter.publicado === '1'
    );
    return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
  }

  if (action === 'auditLog') {
    try {
      registrarAuditLog(
        e.parameter.email   || '',
        e.parameter.recurso || '',
        e.parameter.id      || '',
        e.parameter.campo   || '',
        e.parameter.antes   || '',
        e.parameter.despues || ''
      );
    } catch(err) { Logger.log('auditLog error: ' + err); }
    return ContentService.createTextOutput(JSON.stringify({ ok: true })).setMimeType(ContentService.MimeType.JSON);
  }

  if (action === 'preview_informe') {
    return previewInformeMensual(e.parameter.mes || '');
  }

  // ── AUTH para admin.html ──────────────────────────────────

  if (action === 'verificarEmail') {
    var res = apiVerificarEmail(e.parameter.email || '');
    return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
  }


  if (action === 'api_verificar') {
    var res = apiVerificar(orderId, token);
    return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
  }

  if (action === 'getSolDeOroProductos') {
    var prods = _getSolDeOroProductos();
    return ContentService.createTextOutput(JSON.stringify({ ok: true, productos: prods }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  if (action === 'crearPagoPresencial') {
    var varId  = e.parameter.variante_id  || '';
    var prodId = e.parameter.producto_id  || '';
    if (!varId || !prodId) return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'Faltan parámetros' })).setMimeType(ContentService.MimeType.JSON);
    var res = _crearMPPreferencia(varId, prodId);
    return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
  }

  if (action === 'liquidacion_proveedor') {
    var res = _getLiquidacionProveedor(
      e.parameter.email     || '',
      e.parameter.proveedor || '',
      e.parameter.desde     || '',
      e.parameter.hasta     || ''
    );
    return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
  }

  if (!orderId || !verificarToken(orderId, token)) {
    return HtmlService.createHtmlOutput('<p style="font-family:sans-serif;padding:24px;color:red">QR inválido o expirado.</p>');
  }

  if (action === 'verificar') {
    var adminUrl = 'https://escuela-dandelion.github.io/Comision-Recursos/admin.html?view=qr&id='
                   + encodeURIComponent(orderId) + '&token=' + encodeURIComponent(token);
    return HtmlService.createHtmlOutput(
      '<!DOCTYPE html><html><head><meta charset="UTF-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:-apple-system,sans-serif;background:#f0fdf4;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px}' +
      '.card{background:#fff;border-radius:16px;padding:32px 24px;max-width:360px;width:100%;text-align:center;box-shadow:0 8px 32px rgba(0,0,0,.1)}' +
      'img{width:80px;margin-bottom:16px}.title{font-size:20px;font-weight:800;color:#166534;margin-bottom:8px}.sub{font-size:14px;color:#6b7280;margin-bottom:28px}' +
      '.btn{display:block;width:100%;padding:16px;background:#2d5a27;color:#fff;border:none;border-radius:12px;font-size:16px;font-weight:700;text-decoration:none;cursor:pointer}</style></head>' +
      '<body><div class="card">' +
      '<img src="https://escuela-dandelion.github.io/Comision-Recursos/Logo_Diente_de_Leon_transparent.png">' +
      '<div class="title">✅ Pedido listo para confirmar</div>' +
      '<div class="sub">Tocá el botón para registrar la entrega</div>' +
      '<button class="btn" onclick="window.open(\'' + adminUrl.replace(/'/g, "\\'") + '\',\'_blank\')">Confirmar entrega →</button>' +
      '<button onclick="window.close()" style="margin-top:12px;width:100%;padding:12px;background:none;border:1px solid #d1d5db;border-radius:10px;font-size:14px;color:#6b7280;cursor:pointer">✕ Cerrar</button>' +
      '</div></body></html>'
    ).setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  }
  if (action === 'confirmar')  return paginaConfirmar(orderId, token);

  if (action === 'encuestaTarjeta') {
    var res = _guardarEncuestaTarjeta(
      e.parameter.e   || '',
      e.parameter.n   || '',
      e.parameter.sino || '',
      e.parameter.nps  || '',
      e.parameter.com  || ''
    );
    return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
  }

  return HtmlService.createHtmlOutput('<p>URL inválida.</p>');
}

// ──────────────────────────────────────────────────────────
// LIQUIDACIÓN DE PROVEEDOR
// ──────────────────────────────────────────────────────────

function _getLiquidacionProveedor(email, proveedor, desde, hasta) {
  var emailNorm = (email || '').toLowerCase().trim();
  if (emailNorm !== 'robertson.ine@gmail.com') return { ok: false, error: 'No autorizado' };

  proveedor = (proveedor || '').trim().toUpperCase();
  if (!proveedor) return { ok: false, error: 'Proveedor requerido' };

  function _parseDate(ddmmyyyy) {
    if (!ddmmyyyy) return null;
    var parts = String(ddmmyyyy).split('/');
    if (parts.length < 3) return null;
    return new Date(parseInt(parts[2]), parseInt(parts[1]) - 1, parseInt(parts[0]));
  }
  var dDesde = _parseDate(desde);
  var dHasta = _parseDate(hasta);
  if (dHasta) { dHasta.setHours(23, 59, 59); }

  function _parseRowDate(val) {
    if (val instanceof Date) return val;
    var s = String(val || '').split(' ')[0];
    return _parseDate(s);
  }
  function _fmtDate(val) {
    if (val instanceof Date) return Utilities.formatDate(val, Session.getScriptTimeZone(), 'dd/MM/yyyy');
    return String(val || '').split(' ')[0];
  }

  function _parsePeso(val) {
    if (!val && val !== 0) return 0;
    if (typeof val === 'number') return val;
    var s = String(val).replace(/\$/g, '').replace(/\s/g, '').replace(/\./g, '').replace(',', '.').trim();
    var n = parseFloat(s);
    return isNaN(n) ? 0 : n;
  }

  // Normaliza texto: minúsculas + sin acentos
  function _norm(s) {
    return (s||'').toLowerCase().trim()
      .replace(/á/g,'a').replace(/é/g,'e').replace(/í/g,'i').replace(/ó/g,'o').replace(/ú/g,'u');
  }
  // Coincide si todos los tokens significativos del query están en el target
  function _liqMatch(sheetVal, query) {
    var t = _norm(sheetVal);
    var q = _norm(query);
    if (t === q) return true;
    var words = q.split(/\s+/).filter(function(w){ return w.length > 3; });
    return words.length > 0 && words.every(function(w){ return t.indexOf(w) !== -1; });
  }

  // ── Ventas ──
  var ssV = SpreadsheetApp.openById(CONFIG.VENTAS_SHEET_ID);
  var shV = ssV.getSheetByName('Ventas');
  var vData = shV.getDataRange().getValues();
  var ventas = [];
  for (var i = 1; i < vData.length; i++) {
    var r = vData[i];
    if (!_liqMatch(r[12], proveedor)) continue;
    var d = _parseRowDate(r[0]);
    if (dDesde && d && d < dDesde) continue;
    if (dHasta && d && d > dHasta) continue;
    var costoUnit  = _parsePeso(r[13]);
    var cantidad   = parseInt(r[7]) || 0;
    ventas.push({
      fecha:      _fmtDate(r[0]),
      pedido:     String(r[1] || ''),
      nombre:     String(r[3] || ''),
      producto:   String(r[5] || ''),
      sku:        String(r[6] || ''),
      cantidad:   cantidad,
      costoUnit:  costoUnit,
      costoTotal: costoUnit * cantidad
    });
  }

  // ── Pedidos ──
  var ssP = SpreadsheetApp.openById(CONFIG.PEDIDOS_SHEET_ID);
  var shP = ssP.getSheetByName('Pedidos');
  var pData = shP.getDataRange().getValues();
  var pedidos = [];
  for (var i = 1; i < pData.length; i++) {
    var r = pData[i];
    if (!_liqMatch(r[2], proveedor)) continue;
    pedidos.push({
      norden:     String(r[0] || ''),
      fecha:      _fmtDate(r[1]),
      productos:  String(r[4] || ''),
      estado:     String(r[5] || ''),
      total:      _parsePeso(r[8]),
      estadoPago: String(r[10] || ''),
      fechaPago:  _fmtDate(r[11])
    });
  }

  // ── Caja ──
  var ssC = SpreadsheetApp.openById(CONFIG.CAJA_SHEET_ID);
  var shC = ssC.getSheetByName('Movimientos Diente de Leon');
  var cData = shC.getDataRange().getValues();
  var provNorm  = proveedor.toLowerCase()
    .replace(/á/g,'a').replace(/é/g,'e').replace(/í/g,'i').replace(/ó/g,'o').replace(/ú/g,'u');
  var palabras = provNorm.split(/\s+/).filter(function(w){ return w.length > 3; });
  var caja = [];
  for (var i = 1; i < cData.length; i++) {
    var r = cData[i];
    if ((r[7] || '').toString().trim().toLowerCase() !== 'egreso') continue;
    var descNorm = (r[8] || '').toString().toLowerCase()
      .replace(/á/g,'a').replace(/é/g,'e').replace(/í/g,'i').replace(/ó/g,'o').replace(/ú/g,'u');
    if (palabras.length === 0) continue;
    if (!palabras.every(function(w){ return descNorm.indexOf(w) !== -1; })) continue;
    var monto = _parsePeso(r[5]);
    if (monto <= 0) continue;
    caja.push({
      movimiento:  String(r[0] || ''),
      fecha:       _fmtDate(r[1]),
      descripcion: String(r[8] || ''),
      monto:       monto
    });
  }

  // Cruzar montoPagado en cada pedido parcial usando descripciones de Caja
  var cajaByOrden = {};
  caja.forEach(function(c) {
    var m = c.descripcion.match(/ORD-\d{4}-\d+/i);
    if (m) {
      var k = m[0].toUpperCase();
      cajaByOrden[k] = (cajaByOrden[k] || 0) + c.monto;
    }
  });
  pedidos.forEach(function(p) {
    var k = p.norden.toUpperCase();
    p.montoPagado = cajaByOrden[k] || 0;
  });

  return { ok: true, proveedor: proveedor, desde: desde || '', hasta: hasta || '', ventas: ventas, pedidos: pedidos, caja: caja };
}


// ──────────────────────────────────────────────────────────
// LÓGICA PRINCIPAL
// ──────────────────────────────────────────────────────────

function procesarPedido(order) {
  var orderId    = String(order.id);
  var buyerEmail = order.contact_email;
  var buyerName  = (order.contact_name || 'comprador').split(' ')[0];
  var productos  = order.products.map(function(p) {
    return p.quantity + 'x ' + p.name;
  }).join('\n');

  var token     = generarToken(orderId);
  var verifyUrl = 'https://escuela-dandelion.github.io/Comision-Recursos/admin.html?view=qr&id='
                  + encodeURIComponent(orderId) + '&token=' + encodeURIComponent(token);
  var qrApiUrl  = 'https://api.qrserver.com/v1/create-qr-code/?size=200x200&ecc=L&margin=1&data='
                  + encodeURIComponent(verifyUrl);
  var qrBlob    = UrlFetchApp.fetch(qrApiUrl).getBlob().setName('qr.png').setContentType('image/png');

  enviarEmail(buyerEmail, buyerName, order, qrBlob, productos);
  registrarEnSheet(order, token);
  registrarEnVentas(order);

  Logger.log('Pedido #' + order.number + ' procesado OK — email enviado a ' + buyerEmail);
}

// ──────────────────────────────────────────────────────────
// TIENDANUBE API
// ──────────────────────────────────────────────────────────

// Trae pedidos de TiendaNube con payment_status=pending (cliente aún no pagó)
function fetchPendingPaymentOrders() {
  var url = 'https://api.tiendanube.com/v1/' + CONFIG.STORE_ID + '/orders?payment_status=pending&per_page=50';
  var resp = UrlFetchApp.fetch(url, {
    headers: {
      'Authentication': 'bearer ' + CONFIG.API_TOKEN,
      'User-Agent': CONFIG.TIENDA_NOMBRE + ' (retiro-automatico)'
    },
    muteHttpExceptions: true
  });
  if (resp.getResponseCode() !== 200) return [];
  var orders = JSON.parse(resp.getContentText());
  return (orders || []).filter(function(o) { return o.status !== 'cancelled'; });
}

function fetchOrder(orderId) {
  var url  = 'https://api.tiendanube.com/v1/' + CONFIG.STORE_ID + '/orders/' + orderId;
  var resp = UrlFetchApp.fetch(url, {
    headers: {
      'Authentication': 'bearer ' + CONFIG.API_TOKEN,
      'User-Agent': CONFIG.TIENDA_NOMBRE + ' (retiro-automatico)',
    },
    muteHttpExceptions: true
  });
  if (resp.getResponseCode() !== 200) {
    Logger.log('fetchOrder error ' + resp.getResponseCode() + ': ' + resp.getContentText());
    return null;
  }
  return JSON.parse(resp.getContentText());
}

// ──────────────────────────────────────────────────────────
// EMAIL AL COMPRADOR
// ──────────────────────────────────────────────────────────

function formatearGrado(g) {
  if (!g) return '';
  var s = String(g).trim();
  if (s === 'J' || s.toLowerCase().indexOf('jard') !== -1) return 'Jardín';
  var SUFIJOS = { '1':'er','2':'do','3':'er','4':'to','5':'to','6':'to','7':'mo','8':'vo','9':'no','10':'mo','11':'mo','12':'mo' };
  var n = parseInt(s);
  if (!isNaN(n) && SUFIJOS[String(n)]) return n + SUFIJOS[String(n)] + ' Grado';
  return s; // fallback: devuelve tal cual si no reconoce
}

function leerConfigProductos() {
  var ss    = SpreadsheetApp.openById(CONFIG.VENTAS_SHEET_ID);
  var sheet = ss.getSheetByName('ConfigProductos');
  if (!sheet) return [];
  var data = sheet.getDataRange().getValues();
  var rows = [];
  for (var i = 1; i < data.length; i++) {
    var clave = String(data[i][0] || '').trim().toUpperCase();
    if (!clave) continue;
    var pctGrado   = (data[i][2] !== '' && data[i][2] !== null) ? parseFloat(data[i][2]) : 0;
    var pctEscuela = (data[i][3] !== '' && data[i][3] !== null && data[i][3] !== undefined) ? parseFloat(data[i][3]) : null;
    var vigente    = data[i][4] ? new Date(data[i][4]) : new Date('2000-01-01');
    rows.push({ clave: clave, pctGrado: pctGrado, pctEscuela: pctEscuela, vigente: vigente });
  }
  return rows;
}

// Devuelve la regla más reciente vigente a la fecha del pedido
function buscarRegla(configRows, clave, fechaOrden) {
  var candidatos = configRows.filter(function(r) {
    return r.clave === clave && r.vigente <= fechaOrden;
  });
  if (!candidatos.length) return null;
  candidatos.sort(function(a, b) { return b.vigente - a.vigente; });
  return candidatos[0];
}

function calcularAporteGrado(order) {
  var gradoNorm  = normalizarGradoGAS(order.note || order.notes || '');
  var gradoValido = (gradoNorm && gradoNorm !== '(Sin observaciones)') ? gradoNorm : '';

  var configRows = leerConfigProductos();
  var fechaOrden = order.created_at ? new Date(order.created_at) : new Date();
  var montoGrado   = 0;
  var montoEscuela = 0;
  var nombresEscuelaFija = [];

  // Misma lógica de distribución proporcional del descuento que registrarEnVentas
  var subtotalBruto = (order.products || []).reduce(function(sum, p) {
    return sum + parseFloat(p.price || 0) * (parseInt(p.quantity || 1));
  }, 0);
  var orderTotal = parseFloat(order.total || 0);

  (order.products || []).forEach(function(p) {
    var precio = parseFloat(p.price || 0);
    var qty    = parseInt(p.quantity || 1);
    var sku    = String(p.sku || '').trim().toUpperCase();
    var datos  = fetchDatosDeProducto(p.product_id || '', p.variant_id || '');
    var costo  = datos.costo || 0;
    var marca  = (datos.marca || '').trim().toUpperCase();
    var nombre = (typeof p.name === 'object') ? (p.name.es || '') : (p.name || '');

    var regla = buscarRegla(configRows, sku, fechaOrden)
             || buscarRegla(configRows, 'MARCA:' + marca, fechaOrden)
             || buscarRegla(configRows, 'DEFAULT', fechaOrden)
             || null;

    if (!regla) return;
    // totalPagadoLinea: monto proporcional realmente cobrado (descuento DxC/cupón ya distribuido)
    var proporcion       = subtotalBruto > 0 ? (precio * qty) / subtotalBruto : 1 / (order.products.length || 1);
    var totalPagadoLinea = proporcion * orderTotal;

    if (regla.pctEscuela === 1) {
      nombresEscuelaFija.push(nombre);
      montoEscuela += totalPagadoLinea;
    } else {
      if (gradoValido) {
        montoGrado += totalPagadoLinea * regla.pctGrado;
      }
      if (regla.pctEscuela !== null) {
        montoEscuela += totalPagadoLinea * regla.pctEscuela;
      } else {
        montoEscuela += totalPagadoLinea - (costo * qty) - (gradoValido ? totalPagadoLinea * regla.pctGrado : 0);
      }
    }
  });

  return {
    grado:              gradoValido,
    montoGrado:         Math.round(montoGrado),
    montoEscuela:       Math.max(0, Math.round(montoEscuela)),
    escuelaFija:        nombresEscuelaFija,
    hayEscuelaFija:     nombresEscuelaFija.length > 0,
    hayProductosNormales: nombresEscuelaFija.length < (order.products || []).length
  };
}

function enviarEmail(email, nombre, order, qrBlob, productos) {
  var asunto = 'Diente de Leon - Tu QR para retirar el pedido #' + order.number;

  var bloqueGrado = '';
  var mostrarAporte = new Date() >= new Date('2026-10-01');
  if (mostrarAporte) {
    var aporte = calcularAporteGrado(order);
    var wa = '<a href="https://wa.me/' + CONFIG.INES_TEL + '?text=' + encodeURIComponent('Hola! Quiero consultar sobre el aporte de mi pedido #' + order.number) + '" style="color:#3a7d44">escribinos por WhatsApp</a>';

    if (!aporte.hayEscuelaFija && !aporte.hayProductosNormales) {
      // sin config → no mostrar bloque
    } else if (aporte.hayEscuelaFija && !aporte.hayProductosNormales) {
      // CASO 1: todos los productos van 100% a escuela por definición
      bloqueGrado =
        '<div style="background:#f0f7e6;border-left:4px solid #3a7d44;border-radius:6px;padding:14px 16px;margin:20px 0">' +
        '<p style="margin:0 0 10px 0;font-size:15px;color:#3a7d44"><strong>Tu aporte a la comunidad</strong></p>' +
        '<p style="margin:0 0 10px 0;font-size:14px;color:#555;line-height:1.6">El 100% de la recaudación de esta compra va íntegramente a la Escuela Dandelion.</p>' +
        '<p style="margin:0;font-size:11px;color:#999">Si tenés alguna consulta, ' + wa + '.</p>' +
        '</div>';
    } else if (aporte.hayEscuelaFija && aporte.hayProductosNormales) {
      // CASO 2: compra mixta — algunos productos fijos a escuela, otros con distribución normal
      var filasEscuela = aporte.escuelaFija.map(function(n) {
        return '<tr><td style="padding:4px 0;color:#555">' + n + '</td>' +
               '<td style="padding:4px 0;text-align:right;color:#555">100% Escuela Dandelion</td></tr>';
      }).join('');
      var filaGrado = aporte.montoGrado > 0
        ? '<tr style="border-top:1px solid #c8e6c9"><td style="padding:6px 0;color:#555">Tu aporte al ' + formatearGrado(aporte.grado) + '</td>' +
          '<td style="padding:6px 0;text-align:right;font-weight:700;color:#1a5c2a">$' + aporte.montoGrado.toLocaleString('es-AR') + '</td></tr>'
        : '<tr style="border-top:1px solid #c8e6c9"><td colspan="2" style="padding:6px 0;font-size:12px;color:#888">El resto de los productos también va a la Escuela Dandelion.</td></tr>';
      bloqueGrado =
        '<div style="background:#f0f7e6;border-left:4px solid #3a7d44;border-radius:6px;padding:14px 16px;margin:20px 0">' +
        '<p style="margin:0 0 10px 0;font-size:15px;color:#3a7d44"><strong>Tu aporte a la comunidad</strong></p>' +
        '<table style="width:100%;border-collapse:collapse;font-size:14px">' +
        filasEscuela + filaGrado +
        '</table>' +
        '<p style="margin:10px 0 0 0;font-size:12px;color:#6b9e6b">¡Gracias por apoyar a la comunidad Dandelion!</p>' +
        '<p style="margin:8px 0 0 0;font-size:11px;color:#999">Si tenés alguna consulta, ' + wa + '.</p>' +
        '</div>';
    } else if (aporte.montoGrado > 0) {
      // CASO 3: solo productos normales, el comprador eligió grado
      var totalCompra = parseFloat(order.total || 0);
      bloqueGrado =
        '<div style="background:#f0f7e6;border-left:4px solid #3a7d44;border-radius:6px;padding:14px 16px;margin:20px 0">' +
        '<p style="margin:0 0 10px 0;font-size:15px;color:#3a7d44"><strong>Tu aporte a la comunidad</strong></p>' +
        '<table style="width:100%;border-collapse:collapse;font-size:14px">' +
        '<tr style="border-bottom:1px solid #c8e6c9"><td style="padding:4px 0;color:#888">Tu compra</td>' +
        '<td style="padding:4px 0;text-align:right;color:#888">$' + totalCompra.toLocaleString('es-AR') + '</td></tr>' +
        '<tr><td style="padding:4px 0;color:#555">Tu aporte al ' + formatearGrado(aporte.grado) + '</td>' +
        '<td style="padding:4px 0;text-align:right;font-weight:700;color:#1a5c2a">$' + aporte.montoGrado.toLocaleString('es-AR') + '</td></tr>' +
        '</table>' +
        '<p style="margin:10px 0 0 0;font-size:12px;color:#6b9e6b">¡Gracias por apoyar a la comunidad Dandelion!</p>' +
        '<p style="margin:8px 0 0 0;font-size:11px;color:#999">Este aporte fue asignado al ' + formatearGrado(aporte.grado) + ' porque lo indicaste al momento de hacer tu compra. Si elegiste un destino diferente o querés hacer alguna corrección, ' + wa + '.</p>' +
        '</div>';
    } else {
      // CASO 4: solo productos normales, sin grado seleccionado
      bloqueGrado =
        '<div style="background:#f0f7e6;border-left:4px solid #3a7d44;border-radius:6px;padding:14px 16px;margin:20px 0">' +
        '<p style="margin:0 0 10px 0;font-size:15px;color:#3a7d44"><strong>Tu aporte a la comunidad</strong></p>' +
        '<p style="margin:0 0 10px 0;font-size:14px;color:#555;line-height:1.6">Como no indicaste un grado en especial, tu aporte fue íntegramente para la Escuela Dandelion.</p>' +
        '<p style="margin:0;font-size:11px;color:#999">Si necesitás cambiar el destino de tu aporte o tenés alguna corrección, ' + wa + '.</p>' +
        '</div>';
    }
  }

  var html =
    '<div style="font-family:sans-serif;max-width:520px;margin:auto;padding:24px">' +
    '<div style="text-align:center;padding:16px 0 24px 0">' +
    '<img src="' + LOGO_B64 + '" style="max-width:220px;width:60%" alt="' + CONFIG.TIENDA_NOMBRE + '">' +
    '</div>' +
    '<h2 style="color:#1a1a1a">¡Hola ' + nombre + '!</h2>' +
    '<p>Tu pago fue confirmado. Guardá este QR para retirar tu pedido en el punto de retiro.</p>' +
    '<div style="background:#f5f5f5;padding:16px;border-radius:8px;margin:20px 0">' +
    '<p style="margin:0 0 6px 0"><strong>Pedido #' + order.number + '</strong></p>' +
    '<p style="margin:0;color:#555;white-space:pre-line">' + productos + '</p>' +
    '<p style="margin:10px 0 0 0;color:#555"><strong>Total: ' + order.total + '</strong></p>' +
    '</div>' +
    bloqueGrado +
    '<div style="text-align:center;margin:28px 0">' +
    '<img src="cid:qr_code" width="200" height="200"' +
    ' style="border:1px solid #eee;padding:10px;border-radius:8px" alt="QR Retiro"/>' +
    '<p style="color:#888;font-size:13px;margin-top:8px">Mostrá este QR en el punto de retiro</p>' +
    '</div>' +
    '<p style="font-size:13px;color:#aaa">¿Preguntas? Respondé este email.</p>' +
    '</div>';

  GmailApp.sendEmail(email, asunto, '', {
    htmlBody: html,
    from: 'tiendavirtual.dientedeleon@gmail.com',
    inlineImages: { qr_code: qrBlob }
  });
}

// Convierte emojis (surrogate pairs) a entidades HTML numéricas para que
// los clientes de correo los rendericen sin importar el encoding del servidor.
function _encodeEmojisHtml(str) {
  var out = '';
  for (var i = 0; i < str.length; i++) {
    var c = str.charCodeAt(i);
    if (c >= 0xD800 && c <= 0xDBFF && i + 1 < str.length) {
      var lo = str.charCodeAt(i + 1);
      if (lo >= 0xDC00 && lo <= 0xDFFF) {
        var cp = 0x10000 + (c - 0xD800) * 0x400 + (lo - 0xDC00);
        out += '&#x' + cp.toString(16).toUpperCase() + ';';
        i++;
        continue;
      }
    }
    out += str[i];
  }
  return out;
}

function apiEnviarContacto(destinatario, asunto, mensaje, cc) {
  if (!destinatario || destinatario.indexOf('@') === -1) return { ok: false, error: 'Email inválido' };
  if (!asunto)  asunto  = 'Te contactamos por Tienda Diente de León';
  if (!mensaje) mensaje = '';
  var mensajeHtml = _encodeEmojisHtml(mensaje.replace(/</g,'&lt;').replace(/>/g,'&gt;'));
  // Texto plano sin emojis (evita corrupción en la parte text/plain del multipart)
  var mensajePlano = mensaje.replace(/[\uD800-\uDFFF]/g, '').trim() || '(Ver versión HTML)';
  var html =
    '<!DOCTYPE html><html><head><meta charset="UTF-8"></head><body>' +
    '<div style="font-family:sans-serif;max-width:520px;margin:auto;padding:24px 16px">' +
    '<div style="text-align:center;padding:16px 0 28px 0">' +
    '<img src="' + LOGO_B64 + '" style="max-width:220px;width:60%" alt="' + CONFIG.TIENDA_NOMBRE + '">' +
    '</div>' +
    '<div style="background:#f5f5f5;border-radius:8px;padding:20px 24px;font-size:15px;color:#333;line-height:1.7;white-space:pre-line">' +
    mensajeHtml +
    '</div>' +
    '<p style="font-size:12px;color:#aaa;margin-top:24px;text-align:center">' +
    'Este mensaje fue enviado desde la Tienda Diente de León — Escuela Dandelion Waldorf, Córdoba.' +
    '</p>' +
    '</div>' +
    '</body></html>';
  var opts = {
    htmlBody: html,
    from: 'tiendavirtual.dientedeleon@gmail.com',
    name: CONFIG.TIENDA_NOMBRE
  };
  if (cc && cc.indexOf('@') !== -1) opts.cc = cc;
  try {
    GmailApp.sendEmail(destinatario, asunto, mensajePlano, opts);
    return { ok: true };
  } catch(e) {
    return { ok: false, error: String(e) };
  }
}

// ──────────────────────────────────────────────────────────
// GOOGLE SHEETS
// ──────────────────────────────────────────────────────────

function getSheet() {
  var ss    = SpreadsheetApp.openById(CONFIG.VENTAS_SHEET_ID);
  var sheet = ss.getSheetByName('Retiros');
  if (!sheet) {
    sheet = ss.insertSheet('Retiros');
    sheet.appendRow(['ID interno','Pedido #','Nombre','Email','Productos','Total','Fecha','Estado','Staff','Notas','Grado','Descuento','Tipo Descuento','Envio']);
    sheet.setFrozenRows(1);
    sheet.getRange(1,1,1,11).setFontWeight('bold');
  }
  return sheet;
}

function registrarEnSheet(order, token) {
  var sheet     = getSheet();
  var productos = order.products.map(function(p) {
    return p.quantity + 'x ' + p.name;
  }).join(' | ');

  sheet.appendRow([
    String(order.id),
    order.number,
    order.contact_name,
    order.contact_email,
    productos,
    parseFloat(order.total) || 0,
    new Date(),
    'PENDIENTE',
    '',  // col 9: Staff (se completa al entregar)
    '',  // col 10: Notas (se completa al entregar)
    normalizarGradoGAS(order.note || order.notes || ''), // col 11: Grado (normalizado)
    getOrderDiscount(order),                             // col 12: Descuento total del pedido
    getDiscountType(order),                              // col 13: Tipo de descuento (Cupón / DxC / Cupón+DxC)
    _normalizarEnvio(order)                              // col 14: Punto de retiro / Envio a Domicilio
  ]);
  _invalidarCacheRetiros();
}

function getVentasSheet() {
  var ss    = SpreadsheetApp.openById(CONFIG.VENTAS_SHEET_ID);
  var sheet = ss.getSheetByName('Ventas');
  if (!sheet) {
    sheet = ss.insertSheet('Ventas');
    sheet.appendRow([
      'Fecha','Pedido #','ID Interno','Nombre','Email',
      'Producto','SKU','Cantidad','Precio Unit.','Subtotal Bruto','Total Pedido','Comentarios','Marca','Costo Unit.',
      'Total Pagado Línea','Neto Línea','Fee Procesamiento','Método Pago',
      'Descuento','Tipo Descuento',
      'Aporte Grado','Grado Destino','Aporte Escuela'
    ]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, 23).setFontWeight('bold');
  }
  return sheet;
}

// Cache por "productId:variantId" → { marca, costo }
var _prodCache = {};

// Normaliza el grado escrito libremente por el comprador
function normalizarGradoGAS(g) {
  var s = String(g || '').trim();
  if (!s) return '';
  var l = s.toLowerCase()
    .replace(/[áàä]/g,'a').replace(/[éèë]/g,'e').replace(/[íìï]/g,'i')
    .replace(/[óòö]/g,'o').replace(/[úùü]/g,'u').replace(/ñ/g,'n');

  // Sin grado
  if (l === 'na' || l === 'n/a' || l === 'no aplica' || l === 'ninguno' || l === 'ninguna' || l === '-' || l === 'escuela' || l === 'para la escuela' || l === 'escuela general') return '(Sin observaciones)';

  // Jardín
  if (l.indexOf('jard') !== -1 || l.indexOf('inic') !== -1 || l === 'j') return 'J';

  // Palabras → número
  var PALABRAS = {
    'primer':1,'primero':1,'primerito':1,'1er':1,'1ro':1,
    'segundo':2,'2do':2,'2 grado':2,
    'tercer':3,'tercero':3,'3ro':3,'3er':3,
    'cuarto':4,'4to':4,
    'quinto':5,'5to':5,
    'sexto':6,'6to':6,
    'septimo':7,'setimo':7,'7mo':7,
    'octavo':8,'8vo':8,
    'noveno':9,'9no':9,
    'decimo':10,'10mo':10,
    'undecimo':11,'decimoprimero':11,'11vo':11,'onceavo':11,'once':11,
    'duodecimo':12,'decimosegundo':12,'12vo':12,'doceavo':12,'doce':12
  };
  for (var k in PALABRAS) {
    if (l.indexOf(k) !== -1) return String(PALABRAS[k]);
  }

  // Número directo al inicio
  var m = l.match(/^(\d+)/);
  if (m) {
    var n = parseInt(m[1]);
    if (n >= 1 && n <= 12) return String(n);
  }

  return s; // devuelve original si no se reconoce
}

// Retorna el descuento total del pedido (order.discount ya incluye cupones y DxC)
function getOrderDiscount(order) {
  return parseFloat(order.discount || 0);
}

// Retorna el tipo de descuento: usa promotional_discount para clasificar
function getDiscountType(order) {
  var total = parseFloat(order.discount || 0);
  if (total <= 0) return '';
  var promo = parseFloat((order.promotional_discount && order.promotional_discount.total_discount_amount) || 0);
  if (promo > 0 && (total - promo) > 0.01) return 'Cupón + DxC';
  if (promo > 0) return 'DxC';
  return 'Cupón';
}

function fetchDatosDeProducto(productId, variantId) {
  if (!productId) return { marca: '', costo: 0 };
  var cacheKey = productId + ':' + (variantId || '');
  if (_prodCache[cacheKey] !== undefined) return _prodCache[cacheKey];
  try {
    var url  = 'https://api.tiendanube.com/v1/' + CONFIG.STORE_ID + '/products/' + productId;
    var resp = UrlFetchApp.fetch(url, {
      headers: {
        'Authentication': 'bearer ' + CONFIG.API_TOKEN,
        'User-Agent': CONFIG.TIENDA_NOMBRE + ' (retiro-automatico)'
      },
      muteHttpExceptions: true
    });
    if (resp.getResponseCode() !== 200) { _prodCache[cacheKey] = { marca: '', costo: 0 }; return _prodCache[cacheKey]; }
    var prod = JSON.parse(resp.getContentText());
    var marca = String(prod.brand || '').trim().toUpperCase();

    // El costo está en la variante, no en el producto raíz
    var costo = 0;
    var variants = prod.variants || [];
    if (variantId) {
      for (var i = 0; i < variants.length; i++) {
        if (String(variants[i].id) === String(variantId)) {
          costo = parseFloat(variants[i].cost || 0);
          break;
        }
      }
    }
    // Fallback: primera variante si no hubo match
    if (!costo && variants.length > 0) {
      costo = parseFloat(variants[0].cost || 0);
    }

    var datos = { marca: marca, costo: costo };
    _prodCache[cacheKey] = datos;
    return datos;
  } catch(e) {
    Logger.log('fetchDatosDeProducto error: ' + e);
    _prodCache[cacheKey] = { marca: '', costo: 0 };
    return _prodCache[cacheKey];
  }
}

function fetchMarcaDeProducto(productId) {
  return fetchDatosDeProducto(productId, null).marca;
}

// ── BD Compradores ────────────────────────────────────────────────────────────

function getBDCompradores() {
  return SpreadsheetApp.openById(CONFIG.BD_COMPRADORES_ID).getSheetByName('Hoja 1');
}

// Upsert celular en BD por email. Solo escribe si la celda E está vacía.
function upsertComprador(email, nombre, phone, grado) {
  if (!email) return;
  var emailNorm = email.toLowerCase().trim();
  var sh   = getBDCompradores();
  var data = sh.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0] || '').toLowerCase().trim() === emailNorm) {
      if (phone  && !data[i][4]) sh.getRange(i + 1, 5).setValue(phone);
      if (grado  && !data[i][2]) sh.getRange(i + 1, 3).setValue(grado);
      return;
    }
  }
  // No existe → nueva fila
  sh.appendRow([email, nombre || '', grado || '', '', phone || '']);
}

// Alias para compatibilidad con llamadas anteriores
function upsertCompradorCelular(email, nombre, phone) {
  upsertComprador(email, nombre, phone, '');
}

// Backfill: lee la Hoja Ventas y llena col C (grado) de la BD Compradores
// con el grado más reciente que cada comprador indicó en alguna compra.
// Solo escribe si la celda ya está vacía (no pisa lo que se haya corregido a mano).
// Columnas Ventas: 4=Email, 21=GradoDestino
function backfillGradosCompradores() {
  var ventasSheet = getVentasSheet();
  var ventas      = ventasSheet.getDataRange().getValues();

  // Construir mapa email → grado más reciente (las filas están ordenadas por fecha asc)
  var gradoPorEmail = {};
  for (var i = 1; i < ventas.length; i++) {
    var email = String(ventas[i][4] || '').toLowerCase().trim();
    var grado = String(ventas[i][21] || '').trim();
    if (email && grado) gradoPorEmail[email] = grado; // sobreescribe → queda el más reciente
  }

  Logger.log('Emails con grado en Ventas: ' + Object.keys(gradoPorEmail).length);

  var sh   = getBDCompradores();
  var data = sh.getDataRange().getValues();
  var updated = 0;
  var sinGrado = 0;

  for (var j = 1; j < data.length; j++) {
    var em = String(data[j][0] || '').toLowerCase().trim();
    if (!em) continue;
    var gradoActual = String(data[j][2] || '').trim();
    var gradoNuevo  = gradoPorEmail[em];
    if (gradoNuevo && !gradoActual) {
      sh.getRange(j + 1, 3).setValue(gradoNuevo);
      updated++;
    } else if (!gradoNuevo) {
      sinGrado++;
    }
  }

  Logger.log('backfillGradosCompradores: ' + updated + ' grados cargados.');
  Logger.log('Compradores sin ninguna compra con grado indicado: ' + sinGrado);
}

// Backfill: pagina todos los pedidos pagados de TN y llena la col Celular.
// Ejecutar una sola vez desde el editor de Apps Script.
function backfillCelularesCompradores() {
  var phoneMap = {};
  var page = 1;
  while (true) {
    var url = 'https://api.tiendanube.com/v1/' + CONFIG.STORE_ID +
              '/orders?payment_status=paid&per_page=200&page=' + page;
    var resp = UrlFetchApp.fetch(url, {
      headers: {
        'Authentication': 'bearer ' + CONFIG.API_TOKEN,
        'User-Agent': CONFIG.TIENDA_NOMBRE + ' (backfill-celulares)'
      },
      muteHttpExceptions: true
    });
    if (resp.getResponseCode() !== 200) break;
    var orders = JSON.parse(resp.getContentText());
    if (!orders || orders.length === 0) break;
    orders.forEach(function(o) {
      var em = String(o.contact_email || '').toLowerCase().trim();
      var ph = String(o.contact_phone || '').trim();
      if (em && ph) phoneMap[em] = ph; // sobreescribe: queda el más reciente
    });
    if (orders.length < 200) break;
    page++;
  }
  var sh   = getBDCompradores();
  var data = sh.getDataRange().getValues();
  var updated = 0;
  for (var i = 1; i < data.length; i++) {
    var em = String(data[i][0] || '').toLowerCase().trim();
    if (em && phoneMap[em] && !data[i][4]) {
      sh.getRange(i + 1, 5).setValue(phoneMap[em]);
      updated++;
    }
  }
  Logger.log('backfillCelularesCompradores: ' + updated + ' celulares cargados de ' + Object.keys(phoneMap).length + ' pedidos únicos');
}

// ─────────────────────────────────────────────────────────────────────────────

function registrarEnVentas(order) {
  try {
    var sheet  = getVentasSheet();
    var fecha  = order.created_at ? new Date(order.created_at) : new Date();
    var nota   = order.note || order.notes || '';

    // Subtotal bruto del pedido (suma de precio × qty de todos los productos)
    var subtotalBruto = (order.products || []).reduce(function(sum, p) {
      return sum + parseFloat(p.price || 0) * (p.quantity || 1);
    }, 0);
    var orderTotal      = parseFloat(order.total || 0);
    var paymentMethod   = (order.payment_details && order.payment_details.method) || '';
    var gatewayFee      = CONFIG.GATEWAY_FEES[paymentMethod] || 0;
    var puntoRetiro     = _normalizarEnvio(order);
    var gatewayCost     = orderTotal * gatewayFee;
    var orderNeto       = orderTotal - gatewayCost;

    // Aporte a grado: cargar config una sola vez para todo el pedido
    var configAporte  = leerConfigProductos();
    var gradoNorm     = normalizarGradoGAS(nota);
    var gradoValido   = (gradoNorm && gradoNorm !== '(Sin observaciones)') ? gradoNorm : '';

    order.products.forEach(function(p) {
      var nombre = (typeof p.name === 'object')
        ? (p.name.es || p.name.pt || Object.values(p.name)[0] || '')
        : (p.name || '');
      var sku        = p.sku || '';
      var qty        = p.quantity || 1;
      var precioUnit = parseFloat(p.price || 0);
      var totalLinea = precioUnit * qty;  // subtotal bruto de esta línea
      var proporcion = subtotalBruto > 0 ? totalLinea / subtotalBruto : (1 / (order.products.length || 1));
      var totalPagadoLinea = proporcion * orderTotal;
      var netoLinea        = proporcion * orderNeto;
      var datos      = fetchDatosDeProducto(p.product_id || '', p.variant_id || '');

      // Calcular aportes al grado y escuela para esta línea
      var aporteLinea = 0;
      var aporteEscuelaLinea = 0;
      var skuUp   = sku.trim().toUpperCase();
      var marcaUp = (datos.marca || '').trim().toUpperCase();
      var regla = buscarRegla(configAporte, skuUp, fecha)
               || buscarRegla(configAporte, 'MARCA:' + marcaUp, fecha)
               || buscarRegla(configAporte, 'DEFAULT', fecha)
               || null;
      if (regla) {
        // Aporte grado: solo si el comprador eligió grado
        if (gradoValido) {
          aporteLinea = Math.round(totalPagadoLinea * regla.pctGrado);
        }
        // Aporte escuela: siempre que haya regla vigente
        if (regla.pctEscuela !== null && regla.pctEscuela !== undefined) {
          aporteEscuelaLinea = Math.round(totalPagadoLinea * regla.pctEscuela);
        } else {
          // Usa netoLinea (ya descontado el fee de procesamiento) como base del margen
          var costoTotal = (datos.costo || 0) * qty;
          aporteEscuelaLinea = Math.max(0, Math.round(netoLinea - costoTotal - aporteLinea));
        }
      }

      sheet.appendRow([
        fecha,
        order.number,
        String(order.id),
        order.contact_name  || '',
        order.contact_email || '',
        nombre,
        sku,
        qty,
        precioUnit,
        totalLinea,            // col J (índice 9):  subtotal bruto (precio × qty)
        parseFloat(order.total || 0),  // col K (índice 10): total del pedido
        nota,
        marcaToProveedor(datos.marca) || datos.marca,  // col M (índice 12): Proveedor
        datos.costo,
        totalPagadoLinea,                    // col O (índice 14): monto pagado proporcional (con descuento)
        netoLinea,                           // col P (índice 15): monto neto proporcional
        totalPagadoLinea - netoLinea,        // col Q (índice 16): fee procesamiento proporcional a esta línea
        paymentMethod,                       // col R (índice 17): método de pago
        getOrderDiscount(order),             // col S (índice 18): descuento total del pedido
        getDiscountType(order),              // col T (índice 19): tipo de descuento
        aporteLinea,                         // col U (índice 20): aporte al grado de esta línea
        aporteLinea > 0 ? gradoValido : '',  // col V (índice 21): grado destino — vacío si no hay aporte
        aporteEscuelaLinea                   // col W (índice 22): aporte a la escuela de esta línea
        // col X (índice 23): share de aportes — manejado manualmente, no tocar
      ]);
      // Escribir Marca (Y/25) y Punto de Retiro (Z/26) sin pisar col X
      var lastRow = sheet.getLastRow();
      sheet.getRange(lastRow, 25).setValue(datos.marca);
      sheet.getRange(lastRow, 26).setValue(puntoRetiro);
    });
    upsertComprador(order.contact_email, order.contact_name, order.contact_phone || '', gradoValido || '');
    Logger.log('Ventas: ' + order.products.length + ' fila(s) para pedido #' + order.number);
  } catch(err) {
    Logger.log('Error registrarEnVentas: ' + err);
  }
}

// ── Backfill fees tarjeta ────────────────────────────────────────────────────
// Corrige filas de Ventas con credit_card/debit_card/modo que se registraron
// antes de que esos métodos estuvieran en GATEWAY_FEES (fee quedó en 0).
// Recalcula Fee (col Q), Neto (col P) y Aporte Escuela (col W) para filas de Ventas
// con credit_card/debit_card/modo que se registraron sin fee (fee=0).
// DryRun: solo loguea, no escribe.
function reprocesarVentasTarjetaDryRun() { reprocesarVentasTarjeta(true); }

// Reprocesa TODAS las ventas con tarjeta/modo desde una fecha (incluye las que ya tienen fee).
// Usar cuando cambia el rate del plan (ej. 17/11/2026 → 0.0345).
// Recalcula fee (col Q), neto (col P) y aporte escuela (col W).
function reprocesarVentasTarjetaDesdeDryRun() { reprocesarVentasTarjetaDesde('2026-11-17', true); }
function reprocesarVentasTarjetaDesdeEjecutar() { reprocesarVentasTarjetaDesde('2026-11-17', false); }

function reprocesarVentasTarjetaDesde(desdeStr, dryRun) {
  var METODOS_TARJETA = { 'credit_card': true, 'debit_card': true, 'modo': true };
  var desde  = new Date(desdeStr + 'T00:00:00');
  var sheet  = getVentasSheet();
  var data   = sheet.getDataRange().getValues();
  var config = leerConfigProductos();
  var filas  = 0;

  var pedidoTotales = {};

  for (var i = 1; i < data.length; i++) {
    var row    = data[i];
    var metodo = String(row[17] || '').trim().toLowerCase();
    if (!METODOS_TARJETA[metodo]) continue;

    var rawFecha = row[0];
    var fecha    = rawFecha instanceof Date ? rawFecha : new Date(rawFecha);
    if (isNaN(fecha.getTime()) || fecha < desde) continue;

    var nroPedido        = String(row[1] || '').trim();
    var FEE              = CONFIG.GATEWAY_FEES[metodo];
    var sku              = String(row[6]  || '').trim().toUpperCase();
    var marca            = String(row[24] || row[12] || '').trim().toUpperCase();
    var totalPagadoLinea = parseFloat(row[14]) || 0;
    var costoUnitario    = parseFloat(row[13]) || 0;
    var qty              = parseFloat(row[7])  || 1;
    var costoTotal       = costoUnitario * qty;
    var aporteGrado      = parseFloat(row[20]) || 0;
    var aporteEscActual  = parseFloat(row[22]) || 0;

    var fee  = Math.round(totalPagadoLinea * FEE * 100) / 100;
    var neto = totalPagadoLinea - fee;

    var regla = buscarRegla(config, sku, fecha)
             || buscarRegla(config, 'MARCA:' + marca, fecha)
             || buscarRegla(config, 'DEFAULT', fecha)
             || null;

    var aporteEscNuevo;
    if (regla && regla.pctEscuela !== null && regla.pctEscuela !== undefined) {
      aporteEscNuevo = aporteEscActual;
    } else {
      aporteEscNuevo = Math.max(0, Math.round(neto - costoTotal - aporteGrado));
    }

    if (!pedidoTotales[nroPedido]) {
      pedidoTotales[nroPedido] = {
        fecha:       Utilities.formatDate(fecha, 'America/Argentina/Cordoba', 'dd/MM/yyyy'),
        comprador:   String(row[3] || ''),
        metodo:      metodo,
        totalPagado: 0,
        feeNuevo:    0,
        netoNuevo:   0,
        lineas:      []
      };
    }
    pedidoTotales[nroPedido].totalPagado += totalPagadoLinea;
    pedidoTotales[nroPedido].feeNuevo    += fee;
    pedidoTotales[nroPedido].netoNuevo   += neto;
    pedidoTotales[nroPedido].lineas.push(
      '    · ' + (row[5] || sku) + ' x' + qty +
      ' pagado=' + Math.round(totalPagadoLinea) +
      ' fee→' + fee +
      ' aporteEsc ' + aporteEscActual + '→' + aporteEscNuevo
    );

    filas++;

    if (!dryRun) {
      sheet.getRange(i + 1, 16).setValue(neto);
      sheet.getRange(i + 1, 17).setValue(fee);
      sheet.getRange(i + 1, 23).setValue(aporteEscNuevo);
    }
  }

  var nrosPedido      = Object.keys(pedidoTotales);
  var granTotalPagado = 0;
  var granTotalFee    = 0;
  var granTotalNeto   = 0;

  nrosPedido.forEach(function(nro) {
    var p = pedidoTotales[nro];
    granTotalPagado += p.totalPagado;
    granTotalFee    += p.feeNuevo;
    granTotalNeto   += p.netoNuevo;
    Logger.log(
      '━━ pedido#' + nro + '  ' + p.fecha + '  ' + p.comprador + '  [' + p.metodo + ']\n' +
      p.lineas.join('\n') + '\n' +
      '  TOTAL pedido: pagado=$' + Math.round(p.totalPagado) +
      '  fee=$' + (Math.round(p.feeNuevo * 100) / 100) +
      '  neto=$' + Math.round(p.netoNuevo)
    );
  });

  Logger.log(
    '══════════════════════════════════════════\n' +
    'GRAN TOTAL (' + nrosPedido.length + ' pedidos)\n' +
    '  Total pagado : $' + Math.round(granTotalPagado) + '\n' +
    '  Fee total    : $' + (Math.round(granTotalFee * 100) / 100) + '  ← comparar con TiendaNube\n' +
    '  Neto total   : $' + Math.round(granTotalNeto) + '\n' +
    '══════════════════════════════════════════'
  );

  Logger.log('reprocesarVentasTarjetaDesde(' + desdeStr + '): ' + nrosPedido.length + ' pedido(s), ' + filas + ' fila(s) ' + (dryRun ? '(dry run)' : 'actualizadas'));
}

function reprocesarVentasTarjeta(dryRun) {
  var METODOS_TARJETA = { 'credit_card': true, 'debit_card': true, 'modo': true };
  var sheet  = getVentasSheet();
  var data   = sheet.getDataRange().getValues();
  var config = leerConfigProductos();
  var filas  = 0;

  for (var i = 1; i < data.length; i++) {
    var row    = data[i];
    var metodo = String(row[17] || '').trim().toLowerCase();
    if (!METODOS_TARJETA[metodo]) continue;

    var feeActual = parseFloat(row[16]) || 0;
    if (Math.abs(feeActual) > 0.01) continue; // ya tiene fee → saltar

    var FEE              = CONFIG.GATEWAY_FEES[metodo];
    var fecha            = row[0] instanceof Date ? row[0] : new Date();
    var sku              = String(row[6]  || '').trim().toUpperCase();
    var marca            = String(row[24] || row[12] || '').trim().toUpperCase();
    var totalPagadoLinea = parseFloat(row[14]) || 0;
    var costoUnitario    = parseFloat(row[13]) || 0;
    var qty              = parseFloat(row[7])  || 1;
    var costoTotal       = costoUnitario * qty;
    var aporteGrado      = parseFloat(row[20]) || 0;
    var aporteEscActual  = parseFloat(row[22]) || 0;

    var fee  = totalPagadoLinea * FEE;
    var neto = totalPagadoLinea - fee;

    // Mismo lookup que registrarEnVentas: pctEscuela fijo (ej. Sol de Papel) no cambia;
    // fórmula default recalcula sobre netoLinea.
    var regla = buscarRegla(config, sku, fecha)
             || buscarRegla(config, 'MARCA:' + marca, fecha)
             || buscarRegla(config, 'DEFAULT', fecha)
             || null;

    var aporteEscNuevo;
    if (regla && regla.pctEscuela !== null && regla.pctEscuela !== undefined) {
      aporteEscNuevo = aporteEscActual;
    } else {
      aporteEscNuevo = Math.max(0, Math.round(neto - costoTotal - aporteGrado));
    }

    filas++;
    Logger.log(
      '[' + (dryRun ? 'DRY' : 'WRITE') + '] fila ' + (i + 1) +
      ' pedido#' + row[1] + ' ' + metodo +
      ' totalPagado=' + Math.round(totalPagadoLinea) +
      ' fee=' + Math.round(fee) +
      ' neto=' + Math.round(neto) +
      ' aporteEsc ' + aporteEscActual + '→' + aporteEscNuevo
    );

    if (!dryRun) {
      sheet.getRange(i + 1, 16).setValue(neto);
      sheet.getRange(i + 1, 17).setValue(Math.round(fee * 100) / 100);
      sheet.getRange(i + 1, 23).setValue(aporteEscNuevo);
    }
  }

  Logger.log('reprocesarVentasTarjeta: ' + filas + ' fila(s) ' + (dryRun ? '(dry run, no se escribió nada)' : 'actualizadas'));
}

// ── Backfill fees wire_transfer ──────────────────────────────────────────────
// Essential Plan desde 17/11/2026: wire_transfer pasó de 0 a 0.0121.
// DryRun: loguea todas las ventas wire_transfer desde 17/11 con fee actual vs nuevo.
// Por pedido: aplicar una vez revisado cada caso individualmente.
function reprocesarWireTransferDesdeDryRun()    { reprocesarWireTransferDesde('2026-11-17', true);  }
function reprocesarWireTransferDesdeEjecutar()  { reprocesarWireTransferDesde('2026-11-17', false); }

function reprocesarWireTransferDesde(desdeStr, dryRun) {
  var FEE    = CONFIG.GATEWAY_FEES['wire_transfer'];
  var desde  = new Date(desdeStr + 'T00:00:00');
  var sheet  = getVentasSheet();
  var data   = sheet.getDataRange().getValues();
  var config = leerConfigProductos();
  var filas  = 0;

  // Acumuladores por pedido para el resumen de control
  var pedidoTotales = {}; // nroPedido → { fecha, comprador, totalPagado, feeNuevo, lineas }

  for (var i = 1; i < data.length; i++) {
    var row    = data[i];
    var metodo = String(row[17] || '').trim().toLowerCase();
    if (metodo !== 'wire_transfer') continue;

    var rawFecha = row[0];
    var fecha    = rawFecha instanceof Date ? rawFecha : new Date(rawFecha);
    if (isNaN(fecha.getTime()) || fecha < desde) continue;

    var nroPedido        = String(row[1] || '').trim();
    var totalPagadoLinea = parseFloat(row[14]) || 0;
    var costoUnitario    = parseFloat(row[13]) || 0;
    var qty              = parseFloat(row[7])  || 1;
    var costoTotal       = costoUnitario * qty;
    var aporteGrado      = parseFloat(row[20]) || 0;
    var aporteEscActual  = parseFloat(row[22]) || 0;
    var sku              = String(row[6]  || '').trim().toUpperCase();
    var marca            = String(row[24] || row[12] || '').trim().toUpperCase();

    var fee  = Math.round(totalPagadoLinea * FEE * 100) / 100;
    var neto = totalPagadoLinea - fee;

    var regla = buscarRegla(config, sku, fecha)
             || buscarRegla(config, 'MARCA:' + marca, fecha)
             || buscarRegla(config, 'DEFAULT', fecha)
             || null;

    var aporteEscNuevo;
    if (regla && regla.pctEscuela !== null && regla.pctEscuela !== undefined) {
      aporteEscNuevo = aporteEscActual;
    } else {
      aporteEscNuevo = Math.max(0, Math.round(neto - costoTotal - aporteGrado));
    }

    // Acumular para el resumen por pedido
    if (!pedidoTotales[nroPedido]) {
      pedidoTotales[nroPedido] = {
        fecha:        Utilities.formatDate(fecha, 'America/Argentina/Cordoba', 'dd/MM/yyyy'),
        comprador:    String(row[3] || ''),
        totalPagado:  0,
        feeNuevo:     0,
        netoNuevo:    0,
        lineas:       []
      };
    }
    pedidoTotales[nroPedido].totalPagado += totalPagadoLinea;
    pedidoTotales[nroPedido].feeNuevo    += fee;
    pedidoTotales[nroPedido].netoNuevo   += neto;
    pedidoTotales[nroPedido].lineas.push(
      '    · ' + (row[5] || sku) + ' x' + qty +
      ' pagado=' + Math.round(totalPagadoLinea) +
      ' fee→' + fee +
      ' aporteEsc ' + aporteEscActual + '→' + aporteEscNuevo
    );

    filas++;

    if (!dryRun) {
      sheet.getRange(i + 1, 16).setValue(neto);
      sheet.getRange(i + 1, 17).setValue(fee);
      sheet.getRange(i + 1, 23).setValue(aporteEscNuevo);
    }
  }

  // Log agrupado por pedido con totales para control contra TiendaNube
  var nrosPedido      = Object.keys(pedidoTotales);
  var granTotalPagado = 0;
  var granTotalFee    = 0;
  var granTotalNeto   = 0;

  nrosPedido.forEach(function(nro) {
    var p = pedidoTotales[nro];
    granTotalPagado += p.totalPagado;
    granTotalFee    += p.feeNuevo;
    granTotalNeto   += p.netoNuevo;
    Logger.log(
      '━━ pedido#' + nro + '  ' + p.fecha + '  ' + p.comprador + '\n' +
      p.lineas.join('\n') + '\n' +
      '  TOTAL pedido: pagado=$' + Math.round(p.totalPagado) +
      '  fee=$' + (Math.round(p.feeNuevo * 100) / 100) +
      '  neto=$' + Math.round(p.netoNuevo)
    );
  });

  Logger.log(
    '══════════════════════════════════════════\n' +
    'GRAN TOTAL (' + nrosPedido.length + ' pedidos)\n' +
    '  Total pagado : $' + Math.round(granTotalPagado) + '\n' +
    '  Fee total    : $' + (Math.round(granTotalFee * 100) / 100) + '  ← comparar con TiendaNube\n' +
    '  Neto total   : $' + Math.round(granTotalNeto) + '\n' +
    '══════════════════════════════════════════'
  );

  Logger.log(
    'reprocesarWireTransferDesde: ' + nrosPedido.length + ' pedido(s), ' +
    filas + ' fila(s) ' + (dryRun ? '(dry run)' : 'actualizadas')
  );
}

// Aplica el fee wire_transfer a todas las líneas de un pedido específico.
// Uso: reprocesarWireTransferPorPedido(869)
function reprocesarWireTransferPorPedido(nroPedido) {
  var FEE   = CONFIG.GATEWAY_FEES['wire_transfer'];
  var sheet = getVentasSheet();
  var data  = sheet.getDataRange().getValues();
  var config = leerConfigProductos();
  var filas  = 0;

  for (var i = 1; i < data.length; i++) {
    var row    = data[i];
    if (String(row[1] || '').trim() !== String(nroPedido)) continue;

    var metodo = String(row[17] || '').trim().toLowerCase();
    if (metodo !== 'wire_transfer') {
      Logger.log('Fila ' + (i + 1) + ' pedido#' + nroPedido + ' método=' + metodo + ' — no es wire_transfer, se omite');
      continue;
    }

    var fecha            = row[0] instanceof Date ? row[0] : new Date(row[0]);
    var totalPagadoLinea = parseFloat(row[14]) || 0;
    var costoUnitario    = parseFloat(row[13]) || 0;
    var qty              = parseFloat(row[7])  || 1;
    var costoTotal       = costoUnitario * qty;
    var aporteGrado      = parseFloat(row[20]) || 0;
    var aporteEscActual  = parseFloat(row[22]) || 0;
    var sku              = String(row[6]  || '').trim().toUpperCase();
    var marca            = String(row[24] || row[12] || '').trim().toUpperCase();

    var fee  = Math.round(totalPagadoLinea * FEE * 100) / 100;
    var neto = totalPagadoLinea - fee;

    var regla = buscarRegla(config, sku, fecha)
             || buscarRegla(config, 'MARCA:' + marca, fecha)
             || buscarRegla(config, 'DEFAULT', fecha)
             || null;

    var aporteEscNuevo;
    if (regla && regla.pctEscuela !== null && regla.pctEscuela !== undefined) {
      aporteEscNuevo = aporteEscActual;
    } else {
      aporteEscNuevo = Math.max(0, Math.round(neto - costoTotal - aporteGrado));
    }

    filas++;
    Logger.log(
      'pedido#' + nroPedido + ' fila ' + (i + 1) +
      ' producto=' + (row[5] || '') +
      ' totalPagado=' + Math.round(totalPagadoLinea) +
      ' fee 0→' + fee + ' neto ' + Math.round(totalPagadoLinea) + '→' + Math.round(neto) +
      ' aporteEsc ' + aporteEscActual + '→' + aporteEscNuevo
    );

    sheet.getRange(i + 1, 16).setValue(neto);
    sheet.getRange(i + 1, 17).setValue(fee);
    sheet.getRange(i + 1, 23).setValue(aporteEscNuevo);
  }

  Logger.log('reprocesarWireTransferPorPedido(' + nroPedido + '): ' + filas + ' fila(s) actualizadas');
}

// ── Reprocesar aporte escuela Nazareno ───────────────────────────────────────
// Corrige col W (aporte_escuela) en ventas de NAZARENO donde se usó un %
// incorrecto. La regla correcta es pctEscuela=0.05 (5% del totalPagadoLinea).
// Correr primero reprocesarAporteNazarenoDryRun() para ver qué filas cambian.
function reprocesarAporteNazarenoDryRun()  { reprocesarAporteNazareno(true);  }
function reprocesarAporteNazarenoApply()   { reprocesarAporteNazareno(false); }

function reprocesarAporteNazareno(dryRun) {
  var PCT_ESCUELA_CORRECTO = 0.05;
  var sheet  = getVentasSheet();
  var data   = sheet.getDataRange().getValues();
  var filas  = 0;
  var totalDif = 0;

  for (var i = 1; i < data.length; i++) {
    var row   = data[i];
    var marca = String(row[24] || row[12] || '').trim().toUpperCase();
    if (marca !== 'NAZARENO') continue;

    var totalPagadoLinea = parseFloat(row[14]) || 0;
    var aporteEscActual  = parseFloat(row[22]) || 0;
    var aporteEscNuevo   = Math.round(totalPagadoLinea * PCT_ESCUELA_CORRECTO);

    if (Math.abs(aporteEscNuevo - aporteEscActual) < 1) continue; // ya correcto

    filas++;
    totalDif += (aporteEscNuevo - aporteEscActual);
    Logger.log(
      '[' + (dryRun ? 'DRY' : 'WRITE') + '] fila ' + (i + 1) +
      ' pedido#' + row[1] +
      ' fecha=' + (row[0] instanceof Date ? Utilities.formatDate(row[0], 'America/Argentina/Cordoba', 'dd/MM/yyyy') : row[0]) +
      ' comprador=' + (row[3] || '') +
      ' producto=' + (row[5] || '') +
      ' totalPagado=' + Math.round(totalPagadoLinea) +
      ' aporteEsc ' + aporteEscActual + ' → ' + aporteEscNuevo +
      ' (dif=' + (aporteEscNuevo - aporteEscActual) + ')'
    );

    if (!dryRun) {
      sheet.getRange(i + 1, 23).setValue(aporteEscNuevo);
    }
  }

  Logger.log(
    'reprocesarAporteNazareno: ' + filas + ' fila(s) con diferencia' +
    ' | dif total acumulada=$' + Math.round(totalDif) +
    (dryRun ? ' (dry run, no se escribió nada)' : ' — filas actualizadas')
  );
}

// ── Encuesta método de pago ───────────────────────────────────────────────────
// Enviar el viernes 27/11/2026 a compradores con tarjeta desde 17/11.
// 1. Correr enviarEncuestaMetodoPagoDryRun() para ver destinatarios
// 2. Correr enviarEncuestaMetodoPagoEjecutar() para enviar
function enviarEncuestaMetodoPagoDryRun()   { _encuestaMetodoPago(true);  }
function enviarEncuestaMetodoPagoEjecutar() { _encuestaMetodoPago(false); }

var ENCUESTA_PAGE_URL = 'https://escuela-dandelion.github.io/Comision-Recursos/encuesta-tarjeta.html';

function _encuestaMetodoPago(dryRun) {
  var sheet   = getVentasSheet();
  var data    = sheet.getDataRange().getValues();
  var METODOS = { 'credit_card': true, 'debit_card': true, 'modo': true };
  var desde   = new Date('2026-11-17T00:00:00');

  var compradores = {};
  for (var i = 1; i < data.length; i++) {
    var row    = data[i];
    var metodo = String(row[17] || '').trim().toLowerCase();
    if (!METODOS[metodo]) continue;
    var fecha = row[0] instanceof Date ? row[0] : new Date(row[0]);
    if (fecha < desde) continue;
    var email  = String(row[4] || '').trim();
    var nombre = String(row[3] || '').trim().split(' ')[0];
    if (email && email.indexOf('@') !== -1 && !compradores[email]) {
      compradores[email] = nombre || 'comprador';
    }
  }

  var asunto   = 'Queremos escuchar tu opinion al usar Tarjeta';
  var enviados = 0;

  Object.keys(compradores).forEach(function(email) {
    var nombre = compradores[email];
    var link   = ENCUESTA_PAGE_URL
      + '?e=' + encodeURIComponent(email)
      + '&n=' + encodeURIComponent(nombre);
    Logger.log((dryRun ? '[DRY] ' : '[SEND] ') + nombre + ' <' + email + '>  ' + link);
    if (!dryRun) {
      var html  = _htmlEncuestaEmail(nombre, link);
      var plano = 'Hola ' + nombre + '! Te escribimos con una consulta corta. Entrá al link para responder: ' + link;
      GmailApp.sendEmail(email, asunto, plano, {
        htmlBody: _encodeEmojisHtml(html),
        from:     'tiendavirtual.dientedeleon@gmail.com',
        name:     'Tienda Diente de León'
      });
      enviados++;
    }
  });

  Logger.log('_encuestaMetodoPago: ' + Object.keys(compradores).length + ' destinatarios' +
    (dryRun ? ' (dry run)' : ' — ' + enviados + ' enviados'));
}

function _htmlEncuestaEmail(nombre, link) {
  return '<!DOCTYPE html><html><head><meta charset="UTF-8"></head><body>' +
    '<div style="font-family:sans-serif;max-width:520px;margin:auto;padding:24px 16px">' +
    '<div style="text-align:center;padding:16px 0 28px 0">' +
    '<img src="' + LOGO_B64 + '" style="max-width:220px;width:60%" alt="Tienda Diente de León">' +
    '</div>' +
    '<p style="color:#333;line-height:1.7;margin:0 0 14px 0">Hola, ' + nombre + '!</p>' +
    '<p style="color:#333;line-height:1.7;margin:0 0 20px 0">Estamos evaluando si seguir ofreciendo débito y crédito en la tienda para el año que viene.</p>' +
    '<p style="color:#1a5c2a;font-weight:700;line-height:1.7;margin:0 0 20px 0">Hubieses comprado igual si solo ofrecíamos transferencia, o perdíamos la venta?</p>' +
    '<p style="color:#333;line-height:1.7;margin:0 0 28px 0">Son 3 preguntas, menos de 1 minuto.</p>' +
    '<div style="text-align:center;margin:0 0 28px 0">' +
    '<a href="' + link + '" style="display:inline-block;padding:16px 36px;background:#2e7d32;color:#fff;text-decoration:none;border-radius:12px;font-size:16px;font-weight:700">Responder encuesta</a>' +
    '</div>' +
    '<p style="color:#555;margin:0">El equipo de Diente de León (Comisión de Recursos)</p>' +
    '<hr style="border:none;border-top:1px solid #eee;margin:28px 0">' +
    '<p style="font-size:11px;color:#aaa;margin:0;text-align:center">Tienda Diente de León — Escuela Dandelion Waldorf, Córdoba</p>' +
    '</div></body></html>';
}

function _guardarEncuestaTarjeta(emailEnc, nombre, sino, nps, comentario) {
  try {
    var email = decodeURIComponent(emailEnc);
    if (!sino || !nps) return { ok: false, error: 'Faltan campos obligatorios' };
    var ss    = SpreadsheetApp.openById(CONFIG.VENTAS_SHEET_ID);
    var sheet = ss.getSheetByName('EncuestaTarjeta');
    if (!sheet) {
      sheet = ss.insertSheet('EncuestaTarjeta');
      sheet.appendRow(['Fecha', 'Email', 'Nombre', 'Compra sin tarjeta', 'NPS', 'Comentario']);
      sheet.setFrozenRows(1);
      sheet.getRange(1, 1, 1, 6).setFontWeight('bold');
    }
    sheet.appendRow([new Date(), email, decodeURIComponent(nombre), sino, parseInt(nps) || '', decodeURIComponent(comentario)]);
    return { ok: true };
  } catch(e) {
    Logger.log('_guardarEncuestaTarjeta error: ' + e.message);
    return { ok: false, error: e.message };
  }
}

function yaFueEnviado(orderId) {
  var sheet = getSheet();
  var data  = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(orderId)) return true;
  }
  return false;
}

function marcarEntregado(orderId, staffName, notas, parcial) {
  var sheet = getSheet();
  var data  = sheet.getDataRange().getValues();
  var buyerEmail  = '';
  var buyerName   = '';
  var orderNumber = '';
  var productos   = '';

  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(orderId)) {
      var estadoNuevo = parcial
        ? 'ENTREGA PARCIAL — ' + new Date().toLocaleString('es-AR')
        : 'ENTREGADO ✓ — ' + new Date().toLocaleString('es-AR');
      sheet.getRange(i + 1, 8).setValue(estadoNuevo);
      sheet.getRange(i + 1, 9).setValue(staffName);
      if (notas) sheet.getRange(i + 1, 10).setValue(notas);
      if (!parcial) {
        buyerEmail  = data[i][3];
        buyerName   = data[i][2];
        orderNumber = data[i][1];
        productos   = data[i][4];
      }
      break;
    }
  }

  if (!parcial) {
    marcarFulfillmentTiendanube(orderId);
    if (buyerEmail) {
      enviarEmailEntrega(buyerEmail, buyerName, orderNumber, productos);
    }
  }

}

// ──────────────────────────────────────────────────────────
// PÁGINAS HTML
// ──────────────────────────────────────────────────────────

// JSON endpoint: verifica token, consulta Tiendanube y devuelve datos del pedido
function apiVerificar(orderId, token) {
  if (!orderId || !verificarToken(orderId, token)) {
    return { ok: false, error: 'QR inválido o expirado.' };
  }

  // ¿Ya fue entregado o tiene entrega parcial?
  var sheet = getSheet();
  var data  = sheet.getDataRange().getValues();
  var esParcial    = false;
  var notasPrevias = '';
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(orderId)) {
      var estadoCol = String(data[i][7]);
      if (estadoCol.indexOf('ENTREGADO') !== -1) {
        return {
          ok:            true,
          entregado:     true,
          pedido_numero: data[i][1],
          estado:        estadoCol
        };
      }
      if (estadoCol.indexOf('ENTREGA PARCIAL') !== -1) {
        esParcial    = true;
        notasPrevias = String(data[i][9] || '');
      }
      break;
    }
  }

  var order = fetchOrder(orderId);
  if (!order) return { ok: false, error: 'No se encontró el pedido.' };

  if (order.status === 'cancelled') {
    return { ok: false, error: 'El pedido #' + order.number + ' fue cancelado y no puede entregarse.' };
  }
  if (order.payment_status === 'voided' || order.payment_status === 'refunded') {
    return { ok: false, error: 'El pedido #' + order.number + ' tiene un pago revertido o reembolsado.' };
  }

  return {
    ok:            true,
    entregado:     false,
    parcial:       esParcial,
    notas_previas: notasPrevias,
    order: {
      id:             String(order.id),
      number:         order.number,
      contact_name:   order.contact_name  || '',
      contact_email:  order.contact_email || '',
      total:          order.total || '',
      payment_status: order.payment_status,
      products: (order.products || []).map(function(p) {
        return { name: p.name, quantity: p.quantity };
      })
    }
  };
}

// Página inicial del QR — carga rápido con spinner, luego llama api_verificar
function paginaVerificar(orderId, token) {
  var webAppUrl    = ScriptApp.getService().getUrl();
  var apiUrl       = webAppUrl + '?action=api_verificar&id=' + encodeURIComponent(orderId) + '&token=' + encodeURIComponent(token);
  var portalUrl    = webAppUrl + '?action=portal&pass=' + CONFIG.STAFF_TOKEN;
  var extraParam   = '&token=' + encodeURIComponent(token);
  var staffOptions = CONFIG.STAFF_NAMES.map(function(name) {
    return '<option value="' + name.trim() + '">' + name.trim() + '</option>';
  }).join('');

  var html =
    '<!DOCTYPE html><html><head>' +
    '<meta charset="UTF-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<style>' +
    'body{font-family:sans-serif;padding:20px;max-width:420px;margin:auto;color:#1a1a1a}' +
    'h2{margin-bottom:4px}' +
    '#loading{text-align:center;padding:60px 20px;color:#aaa}' +
    '.spinner{width:40px;height:40px;border:4px solid #eee;border-top-color:#00A650;border-radius:50%;animation:spin .8s linear infinite;margin:0 auto 16px}' +
    '.sc{width:22px;height:22px;border:3px solid #eee;border-top-color:#00A650;border-radius:50%;animation:spin .8s linear infinite;display:inline-block;vertical-align:middle;margin-right:8px}' +
    '@keyframes spin{to{transform:rotate(360deg)}}' +
    '.card{background:#f5f5f5;border-radius:10px;padding:16px;margin:16px 0}' +
    '.btn{display:block;width:100%;padding:18px;background:#00A650;color:#fff;border:none;border-radius:10px;font-size:20px;font-weight:bold;margin-top:24px;cursor:pointer;box-sizing:border-box}' +
    '.btn:disabled{background:#aaa;cursor:not-allowed}' +
    '.btn-portal{display:inline-block;padding:14px 28px;background:#1a1a6e;color:#fff;border-radius:10px;text-decoration:none;font-size:16px;font-weight:bold}' +
    'select,input{width:100%;padding:14px;font-size:16px;border:1px solid #ccc;border-radius:8px;margin:8px 0;box-sizing:border-box}' +
    '#err{color:red;font-weight:bold;text-align:center;display:none;margin:8px 0}' +
    '#sp-confirm{display:none;text-align:center;margin-top:12px;color:#555}' +
    '</style></head><body>' +
    '<div style="text-align:center;padding:16px 0 8px">' +
    '<img src="' + LOGO_B64 + '" style="max-width:200px;width:60%" alt="' + CONFIG.TIENDA_NOMBRE + '">' +
    '</div>' +
    '<div id="loading"><div class="spinner"></div><p>Cargando pedido...</p></div>' +
    '<div id="content" style="display:none"></div>' +
    '<script>' +
    'var WEB_URL="' + webAppUrl + '";' +
    'var ORDEN_ID="' + orderId + '";' +
    'var EXTRA="' + extraParam + '";' +
    'var PORTAL_URL="' + portalUrl + '";' +
    'function esc(s){return String(s||"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;")}' +
    'fetch("' + apiUrl + '",{redirect:"follow"})' +
    '  .then(function(r){return r.json();})' +
    '  .then(function(d){' +
    '    document.getElementById("loading").style.display="none";' +
    '    var c=document.getElementById("content");c.style.display="block";' +
    '    if(!d.ok){' +
    '      c.innerHTML=\'<div style="text-align:center"><p style="font-size:60px;margin:0">&#x274C;</p><h2 style="color:#E63946">Error</h2><p style="color:#555">\'+esc(d.error||"Error desconocido")+\'</p></div>\';' +
    '      return;' +
    '    }' +
    '    if(d.entregado){' +
    '      c.innerHTML=\'<div style="text-align:center">\'' +
    '        +\'<p style="font-size:60px;margin:0">&#x2705;</p>\'' +
    '        +\'<h2 style="color:#00A650">Pedido #\'+d.pedido_numero+\'</h2>\'' +
    '        +\'<p style="font-size:18px;color:#555">Este pedido ya fue entregado.</p>\'' +
    '        +\'<p style="color:#aaa;font-size:13px">\'+esc(d.estado)+\'</p>\'' +
    '        +\'<br><a href="\'+PORTAL_URL+\'" class="btn-portal">&#x2190; Volver al portal</a></div>\';' +
    '      return;' +
    '    }' +
    '    var isParcial=d.parcial===true;' +
    '    var notasPrev=d.notas_previas||"";' +
    '    var o=d.order;' +
    '    var pagoOk=o.payment_status==="paid";' +
    '    var est=pagoOk' +
    '      ?\'<span style="color:#00A650;font-weight:bold;font-size:18px">&#x2713; PAGO CONFIRMADO</span>\'' +
    '      :\'<span style="color:#E63946;font-weight:bold;font-size:18px">&#x26A0; PAGO NO CONFIRMADO</span>\';' +
    '    var items=o.products.map(function(p){return\'<li style="padding:4px 0">\'+p.quantity+\'x <strong>\'+esc(p.name)+\'</strong></li>\';}).join("");' +
    '    var parcialBanner=isParcial' +
    '      ?\'<div style="background:#fff3cd;border:1px solid #f97316;border-radius:8px;padding:12px 16px;margin:0 0 12px">\'' +
    '        +\'<strong>&#x26A0; Entrega parcial pendiente</strong>\'' +
    '        +\'<p style="margin:6px 0 0;font-size:14px;color:#555">En la entrega anterior qued\\u00f3 algo sin entregar.</p>\'' +
    '        +(notasPrev?\'<p style="margin:6px 0 0;font-size:13px;color:#374151;background:#fffbeb;padding:6px 10px;border-radius:4px">\\u201C\'+esc(notasPrev)+\'\\u201D</p>\':"")' +
    '        +\'</div>\':"";' +
    '    var notasInput=\'<label style="display:block;margin-top:16px;font-weight:bold;font-size:14px">Notas (opcional)</label>\'' +
    '      +\'<textarea id="notas" style="width:100%;padding:10px;font-size:15px;border:1px solid #ccc;border-radius:8px;margin:8px 0;box-sizing:border-box;min-height:70px">\'+esc(isParcial?notasPrev:"")+\'</textarea>\';' +
    '    var checkParcial=\'<label style="display:flex;align-items:center;gap:10px;margin:12px 0;font-size:15px;cursor:pointer"><input type="checkbox" id="chk-parcial" data-wasparcial="\'+(isParcial?"1":"0")+\'" style="width:20px;height:20px;flex-shrink:0" onchange="actualizarBtn()"> Queda algo pendiente de entregar</label>\';' +
    '    var btnLabel=isParcial?"Confirmar entrega completa":"Confirmar entrega";' +
    '    var formHtml=pagoOk' +
    '      ?(\'<label>Tu nombre:</label><select id="staff">' + staffOptions + '</select>\')+checkParcial+notasInput+(\'<button id="btn" class="btn" onclick="confirmar()">\'+btnLabel+\'</button><p id="sp-confirm"><span class="sc"></span>Registrando entrega...</p>\')' +
    '      :\'<p style="color:#E63946;text-align:center">No se puede entregar: pago pendiente.</p>\';' +
    '    c.innerHTML=parcialBanner+\'<h2>Pedido #\'+o.number+\'</h2><p>\'+est+\'</p>\'' +
    '      +\'<div class="card"><p style="margin:0 0 4px"><strong>\'+esc(o.contact_name)+\'</strong></p>\'' +
    '      +\'<p style="margin:0;color:#888;font-size:14px">\'+esc(o.contact_email)+\'</p></div>\'' +
    '      +\'<div class="card"><ul style="margin:0;padding-left:18px">\'+items+\'</ul>\'' +
    '      +\'<p style="margin:12px 0 0"><strong>Total: \'+esc(o.total)+\'</strong></p></div>\'' +
    '      +\'<p id="err"></p>\'' +
    '      +formHtml;' +
    '  })' +
    '  .catch(function(){' +
    '    document.getElementById("loading").style.display="none";' +
    '    document.getElementById("content").innerHTML=\'<p style="color:red;text-align:center">Error de conexi\\u00f3n. Recarg\\u00e1 la p\\u00e1gina.</p>\';' +
    '    document.getElementById("content").style.display="block";' +
    '  });' +
    'function actualizarBtn(){' +
    '  var chk=document.getElementById("chk-parcial");' +
    '  var btn=document.getElementById("btn");' +
    '  if(!chk||!btn)return;' +
    '  var wasParcial=chk.getAttribute("data-wasparcial")==="1";' +
    '  btn.textContent=chk.checked?(wasParcial?"Actualizar notas":"Guardar entrega parcial"):(wasParcial?"Confirmar entrega completa":"Confirmar entrega");' +
    '}' +
    'function confirmar(){' +
    '  var staff=document.getElementById("staff").value;' +
    '  if(!staff){var el=document.getElementById("err");el.textContent="Seleccion\\u00e1 tu nombre.";el.style.color="red";el.style.display="block";return;}' +
    '  var btn=document.getElementById("btn");' +
    '  var notasEl=document.getElementById("notas");' +
    '  var notas=notasEl?notasEl.value.trim():"";' +
    '  var chkEl=document.getElementById("chk-parcial");' +
    '  var parcial=chkEl&&chkEl.checked?"1":"0";' +
    '  btn.disabled=true;' +
    '  document.getElementById("sp-confirm").style.display="block";' +
    '  document.getElementById("err").style.display="none";' +
    '  var url=WEB_URL+"?action=api_entregar&id="+encodeURIComponent(ORDEN_ID)+"&staff="+encodeURIComponent(staff)+"&notas="+encodeURIComponent(notas)+"&parcial="+parcial+EXTRA;' +
    '  fetch(url,{redirect:"follow"})' +
    '    .then(function(r){return r.json();})' +
    '    .then(function(data){' +
    '      if(data.ok){' +
    '        var esParcialResp=data.parcial===true;' +
    '        document.body.innerHTML=\'<div style="font-family:sans-serif;text-align:center;padding:48px 24px;max-width:420px;margin:auto">\'' +
    '          +(esParcialResp' +
    '            ?\'<p style="font-size:72px;margin:0">&#x26A0;&#xFE0F;</p><h2 style="color:#f97316;margin:16px 0 8px">Entrega parcial registrada</h2><p style="color:#555;margin-bottom:32px">La familia volver\\u00e1 por el resto. El QR sigue activo.</p>\'' +
    '            :\'<p style="font-size:72px;margin:0">&#x2705;</p><h2 style="color:#00A650;margin:16px 0 8px">\\u00a1Entrega registrada!</h2><p style="color:#555;margin-bottom:32px">El pedido fue marcado como entregado.</p>\')+' +
    '          \'<a href="\'+PORTAL_URL+\'" style="display:inline-block;padding:14px 28px;background:#1a1a6e;color:#fff;border-radius:10px;text-decoration:none;font-size:16px;font-weight:bold">\\u2190 Volver al portal</a></div>\';' +
    '      }else{' +
    '        var el=document.getElementById("err");' +
    '        el.textContent=data.error||"Error desconocido.";' +
    '        el.style.color="red";el.style.display="block";' +
    '        btn.disabled=false;' +
    '        document.getElementById("sp-confirm").style.display="none";' +
    '      }' +
    '    })' +
    '    .catch(function(){' +
    '      var el=document.getElementById("err");' +
    '      el.textContent="Error de red. Intent\\u00e1 de nuevo.";' +
    '      el.style.color="red";el.style.display="block";' +
    '      btn.disabled=false;' +
    '      document.getElementById("sp-confirm").style.display="none";' +
    '    });' +
    '}' +
    '<\/script>' +
    '</body></html>';

  return HtmlService.createHtmlOutput(html)
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function paginaPortalStaff(mostrarExito) {
  var sheet     = getSheet();
  var data      = sheet.getDataRange().getValues();
  var webAppUrl = ScriptApp.getService().getUrl();

  var pagosClientePendientes = fetchPendingPaymentOrders();

  var pendientes = [];
  var entregados = [];

  for (var i = 1; i < data.length; i++) {
    var row = data[i];
    var entregado = String(row[7]).indexOf('ENTREGADO') !== -1;
    var esParcialRow = String(row[7]).indexOf('ENTREGA PARCIAL') !== -1;
    var item = {
      id:        String(row[0]),
      numero:    row[1],
      nombre:    row[2],
      productos: row[4],
      total:     row[5],
      fecha:     row[6] ? new Date(row[6]).toLocaleString('es-AR') : '',
      estado:    row[7],
      parcial:   esParcialRow,
      urlVer:    'https://escuela-dandelion.github.io/Comision-Recursos/admin.html?view=qr&id=' + row[0] + '&token=' + generarToken(String(row[0])),
      urlAdmin:  webAppUrl + '?action=entregar_admin&id=' + row[0] + '&pass=' + CONFIG.STAFF_TOKEN
    };
    if (entregado) entregados.push(item); else pendientes.push(item);
  }

  function filaHtml(item, esEntregado) {
    var bg    = esEntregado ? '#f5fff8' : (item.parcial ? '#fffbeb' : '#fff');
    var badge = esEntregado
      ? '<span style="background:#e0f5e0;color:#00A650;padding:2px 8px;border-radius:12px;font-size:12px">✓ entregado</span>'
      : item.parcial
        ? '<span style="background:#fff3cd;color:#9a3412;padding:2px 8px;border-radius:12px;font-size:12px">⚠ entrega parcial</span>'
        : '<span style="background:#fff3cd;color:#856404;padding:2px 8px;border-radius:12px;font-size:12px">pendiente</span>';

    var acciones = '';
    if (!esEntregado) {
      acciones =
        '<a href="' + item.urlVer + '" style="color:#3483FA;font-size:13px;text-decoration:none;margin-right:10px">Ver →</a>' +
        '<a href="' + item.urlAdmin + '" style="color:#fff;background:#00A650;font-size:12px;text-decoration:none;padding:4px 10px;border-radius:6px">Entregar</a>';
    }

    return '<tr style="background:' + bg + ';border-bottom:1px solid #eee">' +
      '<td style="padding:12px 8px">' +
        '<strong>Pedido #' + item.numero + '</strong><br>' +
        '<span style="color:#555;font-size:13px">' + item.nombre + '</span><br>' +
        '<span style="color:#888;font-size:12px">' + item.productos + '</span>' +
      '</td>' +
      '<td style="padding:12px 8px;text-align:right;white-space:nowrap">' +
        '<strong>' + item.total + '</strong><br>' +
        badge + '<br>' +
        '<div style="margin-top:6px">' + acciones + '</div>' +
      '</td>' +
      '</tr>';
  }

  function filaHtmlPagoCliente(order) {
    var prods = (order.products || []).map(function(p) {
      var n = (p.name && typeof p.name === 'object') ? (p.name.es || p.name.pt || Object.values(p.name)[0] || '') : (p.name || '');
      return p.quantity + 'x ' + n;
    });
    var prodsCorto = prods.join(', ');
    var prodsLargo = prods.join('\n');

    // Buscar alias del proveedor según la marca del primer producto
    var marcaKey = '';
    if (order.products && order.products[0] && order.products[0].brand) {
      marcaKey = String(order.products[0].brand).toUpperCase();
    }
    var pagoInfo = CONFIG.ALIAS_PAGO[marcaKey];
    var aliasLine = pagoInfo ? '\nAlias: ' + pagoInfo.alias + (pagoInfo.cbu ? '\nCBU: ' + pagoInfo.cbu : '') + (pagoInfo.titular ? '\nTitular: ' + pagoInfo.titular : '') : '';

    var msg = encodeURIComponent(
      '🌼 Diente de León — Pago pendiente de cliente\n\n' +
      'Pedido #' + order.number + '\n' +
      'Cliente: ' + (order.contact_name || '') + ' (' + (order.contact_email || '') + ')\n' +
      'Productos:\n' + prodsLargo + '\n' +
      'Total: $' + order.total +
      aliasLine
    );
    var waLink = 'https://wa.me/' + CONFIG.INES_TEL + '?text=' + msg;

    return '<tr style="background:#fff;border-bottom:1px solid #eee">' +
      '<td style="padding:12px 8px">' +
        '<strong>Pedido #' + order.number + '</strong><br>' +
        '<span style="color:#555;font-size:13px">' + (order.contact_name || '') + '</span><br>' +
        '<span style="color:#888;font-size:12px">' + prodsCorto + '</span>' +
      '</td>' +
      '<td style="padding:12px 8px;text-align:right;white-space:nowrap">' +
        '<strong>$' + order.total + '</strong><br>' +
        '<span style="background:#fdecea;color:#c62828;padding:2px 8px;border-radius:12px;font-size:12px">sin pagar</span><br>' +
        '<div style="margin-top:6px"><a href="' + waLink + '" style="color:#fff;background:#25D366;font-size:12px;text-decoration:none;padding:6px 10px;border-radius:6px">💬 Solicitar pago</a></div>' +
      '</td>' +
      '</tr>';
  }

  var filasPagoCliente = pagosClientePendientes.length > 0
    ? pagosClientePendientes.map(filaHtmlPagoCliente).join('')
    : '';

  var filasPendientes = pendientes.length > 0
    ? pendientes.map(function(i) { return filaHtml(i, false); }).join('')
    : '<tr><td colspan="2" style="padding:20px;text-align:center;color:#aaa">Sin pedidos pendientes</td></tr>';

  var filasEntregados = entregados.slice(-10).reverse()
    .map(function(i) { return filaHtml(i, true); }).join('');

  var html =
    '<html><head>' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<style>' +
    'body{font-family:sans-serif;padding:0;margin:0;background:#f5f5f5;color:#1a1a1a}' +
    '.header{background:#1a1a1a;color:#fff;padding:16px 20px;position:sticky;top:0;z-index:10}' +
    '.header h1{margin:0;font-size:20px}' +
    '.header p{margin:4px 0 0;font-size:13px;color:#aaa}' +
    '.section{padding:16px 12px 4px;font-size:11px;font-weight:bold;color:#888;text-transform:uppercase;letter-spacing:1px}' +
    'table{width:100%;border-collapse:collapse;background:#fff}' +
    '.badge-count{background:#E63946;color:#fff;border-radius:12px;padding:2px 8px;font-size:13px;margin-left:8px}' +
    '</style></head><body>' +
    '<div class="header">' +
    '<h1>' + CONFIG.TIENDA_NOMBRE + '</h1>' +
    '<p>Portal de retiros — ' + new Date().toLocaleDateString('es-AR') + '</p>' +
    '</div>' +
    (mostrarExito ? '<div style="background:#00A650;color:#fff;padding:14px 20px;text-align:center;font-weight:bold;font-size:16px">&#x2705; Pedido marcado como entregado</div>' : '') +
    (filasPagoCliente ? '<div class="section" style="color:#c62828">⚠️ Sin pagar<span class="badge-count" style="background:#c62828">' + pagosClientePendientes.length + '</span></div><table>' + filasPagoCliente + '</table>' : '') +
    '<div class="section">Pendientes de entrega' +
    (pendientes.length > 0 ? '<span class="badge-count">' + pendientes.length + '</span>' : '') +
    '</div>' +
    '<table>' + filasPendientes + '</table>' +
    '<div class="section">Últimas entregas</div>' +
    '<table>' + (filasEntregados || '<tr><td style="padding:20px;text-align:center;color:#aaa">Sin entregas registradas</td></tr>') + '</table>' +
    '<div style="height:40px"></div>' +
    '</body></html>';

  return HtmlService.createHtmlOutput(html)
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function paginaConfirmar(orderId, token, errorMsg, adminPass) {
  var webAppUrl    = ScriptApp.getService().getUrl();
  var portalUrl    = webAppUrl + '?action=portal&pass=' + CONFIG.STAFF_TOKEN + '&entregado=1';
  var staffOptions = CONFIG.STAFF_NAMES.map(function(name) {
    return '<option value="' + name.trim() + '">' + name.trim() + '</option>';
  }).join('');

  // El endpoint AJAX que registra la entrega, devuelve JSON
  var extraParam = adminPass
    ? '&pass=' + encodeURIComponent(adminPass)
    : '&token=' + encodeURIComponent(token);

  var html =
    '<!DOCTYPE html><html><head>' +
    '<meta charset="UTF-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<style>' +
    'body{font-family:sans-serif;padding:24px;max-width:420px;margin:auto;color:#1a1a1a}' +
    'h2{text-align:center}' +
    'select,input{width:100%;padding:14px;font-size:16px;border:1px solid #ccc;border-radius:8px;margin:8px 0;box-sizing:border-box}' +
    '.btn{display:block;width:100%;padding:16px;background:#00A650;color:#fff;border:none;border-radius:10px;font-size:18px;font-weight:bold;margin-top:16px;cursor:pointer}' +
    '.btn:disabled{background:#aaa;cursor:not-allowed}' +
    '#error{color:red;font-weight:bold;text-align:center;display:none;margin:8px 0}' +
    '#loading{text-align:center;display:none;color:#555;margin-top:16px}' +
    '</style></head><body>' +
    '<div style="text-align:center;padding:16px 0 8px 0">' +
    '<img src="' + LOGO_B64 + '" style="max-width:200px;width:60%" alt="' + CONFIG.TIENDA_NOMBRE + '">' +
    '</div>' +
    '<h2>Confirmar entrega</h2>' +
    '<p style="text-align:center;color:#555">Pedido #' + getOrderNumber(orderId) + '</p>' +
    '<p id="error">' + (errorMsg || '') + '</p>' +
    '<label>Tu nombre:</label>' +
    '<select id="staff">' + staffOptions + '</select>' +
    '<button id="btn" class="btn" onclick="confirmar()">&#x2713; Confirmar entrega</button>' +
    '<p id="loading">Registrando entrega...</p>' +
    '<script>' +
    'var WEB_URL="' + webAppUrl + '";' +
    'var PORTAL_URL="' + portalUrl + '";' +
    'var ORDEN_ID="' + orderId + '";' +
    'var EXTRA="' + extraParam + '";' +
    (errorMsg ? 'document.getElementById("error").style.display="block";' : '') +
    'function confirmar(){' +
    '  var staff=document.getElementById("staff").value;' +
    '  if(!staff){var el=document.getElementById("error");el.textContent="Seleccion\\u00e1 tu nombre.";el.style.display="block";return;}' +
    '  var btn=document.getElementById("btn");' +
    '  btn.disabled=true;' +
    '  document.getElementById("loading").style.display="block";' +
    '  document.getElementById("error").style.display="none";' +
    '  var url=WEB_URL+"?action=api_entregar&id="+encodeURIComponent(ORDEN_ID)+"&staff="+encodeURIComponent(staff)+EXTRA;' +
    '  fetch(url,{redirect:"follow"})' +
    '    .then(function(r){return r.json();})' +
    '    .then(function(data){' +
    '      if(data.ok){' +
    '        document.body.innerHTML=' +
    '          \'<div style="font-family:sans-serif;text-align:center;padding:48px 24px;max-width:420px;margin:auto">\'' +
    '          +\'<p style="font-size:72px;margin:0">\\u2705</p>\'' +
    '          +\'<h2 style="color:#00A650;margin:16px 0 8px">\\u00a1Entrega registrada!</h2>\'' +
    '          +\'<p style="color:#555;margin-bottom:32px">El pedido fue marcado como entregado.</p>\'' +
    '          +\'<a href="\'+PORTAL_URL+\'" style="display:inline-block;padding:14px 28px;background:#00A650;color:#fff;border-radius:10px;text-decoration:none;font-size:16px;font-weight:bold">\\u2190 Volver al portal</a>\'' +
    '          +\'</div>\';' +
    '      } else {' +
    '        var el=document.getElementById("error");' +
    '        el.textContent=data.error||"Error desconocido.";' +
    '        el.style.display="block";' +
    '        btn.disabled=false;' +
    '        document.getElementById("loading").style.display="none";' +
    '      }' +
    '    })' +
    '    .catch(function(e){' +
    '      document.getElementById("error").textContent="Error de red. Intent\\u00e1 de nuevo.";' +
    '      document.getElementById("error").style.display="block";' +
    '      btn.disabled=false;' +
    '      document.getElementById("loading").style.display="none";' +
    '    });' +
    '}' +
    '<\/script>' +
    '</body></html>';

  return HtmlService.createHtmlOutput(html)
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function paginaEntregado(orderId, staffName) {
  var webAppUrl = ScriptApp.getService().getUrl();
  var portalUrl = webAppUrl + '?action=portal&pass=' + CONFIG.STAFF_TOKEN + '&entregado=1';
  var html =
    '<!DOCTYPE html><html><head>' +
    '<meta charset="UTF-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta http-equiv="refresh" content="0;url=' + portalUrl + '">' +
    '</head><body>' +
    '<p style="font-family:sans-serif;padding:24px;text-align:center">' +
    '&#x2705; Entregado! <a href="' + portalUrl + '">Volver al portal</a>' +
    '</p>' +
    '</body></html>';
  return HtmlService.createHtmlOutput(html);
}

// ──────────────────────────────────────────────────────────
// TOKEN DE SEGURIDAD
// ──────────────────────────────────────────────────────────

function generarToken(orderId) {
  var raw  = String(orderId) + CONFIG.SECRET;
  var hash = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, raw);
  return hash.slice(0, 8)
    .map(function(b) { return (b < 0 ? b + 256 : b).toString(16).padStart(2, '0'); })
    .join('')
    .substring(0, 12);
}

function verificarToken(orderId, token) {
  return generarToken(orderId) === token;
}

function getOrderNumber(orderId) {
  var data = getSheet().getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(orderId)) return data[i][1];
  }
  return orderId; // fallback: si no lo encuentra, muestra el ID interno
}

// ──────────────────────────────────────────────────────────
// ENTREGA
// ──────────────────────────────────────────────────────────

function apiEntregar(orderId, staffName, adminPass, token, notas, email, parcial) {
  if (adminPass) {
    if (adminPass !== CONFIG.STAFF_TOKEN) return { ok: false, error: 'Acceso no autorizado.' };
  } else {
    if (!orderId || !verificarToken(orderId, token)) return { ok: false, error: 'QR inválido o expirado.' };
  }
  var staffKey = staffName ? staffName.trim() : '';
  if (!staffKey) return { ok: false, error: 'Seleccioná tu nombre.' };
  try {
    marcarEntregado(orderId, staffKey, notas || '', parcial || false);
    _invalidarCacheRetiros();
  } catch(err) {
    Logger.log('Error al marcar entregado: ' + err);
    return { ok: false, error: 'No se pudo registrar la entrega: ' + err.message };
  }
  return { ok: true, parcial: parcial || false };
}

function procesarEntrega(orderId, staffName) {
  var res = apiEntregar(orderId, staffName, null, generarToken(orderId));
  if (!res.ok) return paginaConfirmar(orderId, generarToken(orderId), res.error);
  return paginaPortalStaff(true);
}

function paginaError(mensaje) {
  return HtmlService.createHtmlOutput(
    '<html><head><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<style>body{font-family:sans-serif;padding:32px 24px;max-width:420px;margin:auto;text-align:center;color:#1a1a1a}</style>' +
    '</head><body>' +
    '<p style="font-size:60px;margin:0">&#x26A0;</p>' +
    '<h2 style="color:#E63946">Error</h2>' +
    '<p style="color:#555">' + mensaje + '</p>' +
    '<p style="font-size:13px;color:#aaa">Contactá al administrador.</p>' +
    '</body></html>'
  ).setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function marcarFulfillmentTiendanube(orderId) {
  try {
    var url = 'https://api.tiendanube.com/v1/' + CONFIG.STORE_ID + '/orders/' + orderId + '/fulfill';
    var resp = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({ notify_customer: true }),
      headers: {
        'Authentication': 'bearer ' + CONFIG.API_TOKEN,
        'User-Agent': CONFIG.TIENDA_NOMBRE + ' (retiro-automatico)',
      },
      muteHttpExceptions: true
    });
    var code = resp.getResponseCode();
    Logger.log('TiendaNube fulfill → HTTP ' + code + ' | ' + resp.getContentText().substring(0, 300));
  } catch(err) {
    Logger.log('Error fulfillment TiendaNube: ' + err);
  }
}

function enviarEmailEntrega(email, nombre, numeroPedido, productos) {
  try {
    var asunto = '✅ Tu pedido #' + numeroPedido + ' fue entregado — Diente de León';
    var cuerpo =
      'Hola ' + nombre + ',\n\n' +
      'Tu pedido #' + numeroPedido + ' fue entregado correctamente. 🎉\n\n' +
      'Productos:\n' + productos + '\n\n' +
      'Muchas gracias por tu compra en la tienda Diente de León.\n\n' +
      'Comisión de Recursos\nEscuela Diente de León';
    GmailApp.sendEmail(email, asunto, cuerpo, { from: 'tiendavirtual.dientedeleon@gmail.com' });
    Logger.log('Email entrega enviado a ' + email);
  } catch(err) {
    Logger.log('Error email entrega: ' + err);
  }
}

// ──────────────────────────────────────────────────────────
// UTILIDADES
// ──────────────────────────────────────────────────────────

// Trae todas las órdenes pagadas de Tiendanube con paginación
function fetchAllPaidOrders() {
  var allOrders = [];
  var page = 1;
  while (true) {
    var url = 'https://api.tiendanube.com/v1/' + CONFIG.STORE_ID +
              '/orders?payment_status=paid&per_page=200&page=' + page;
    var resp = UrlFetchApp.fetch(url, {
      headers: {
        'Authentication': 'bearer ' + CONFIG.API_TOKEN,
        'User-Agent': CONFIG.TIENDA_NOMBRE + ' (retiro-automatico)'
      },
      muteHttpExceptions: true
    });
    var batch = JSON.parse(resp.getContentText());
    if (!batch || batch.length === 0) break;
    allOrders = allOrders.concat(batch);
    Logger.log('Página ' + page + ': ' + batch.length + ' pedidos');
    if (batch.length < 200) break;
    page++;
  }
  // Ordenar de más viejo a más nuevo por ID (IDs son secuenciales en TiendaNube)
  allOrders.sort(function(a, b) { return a.id - b.id; });
  return allOrders;
}

// Borra la pestaña Ventas y la rellena con todos los pedidos pagados históricos
function reprocesarVentas() {
  Logger.log('Iniciando reproceso de Ventas...');

  // Limpiar hoja (dejando el encabezado)
  var sheet = getVentasSheet();
  var lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.deleteRows(2, lastRow - 1);
  }

  var orders = fetchAllPaidOrders();
  Logger.log('Total pedidos pagados: ' + orders.length);

  // Diagnóstico: loguear el primer pedido individual para ver si trae gateway_cost

  var registrados = 0;
  orders.forEach(function(order) {
    if (order.status === 'cancelled') return;
    // Fetch individual para obtener gateway_cost (no disponible en endpoint de lista)
    var fullOrder = fetchOrder(String(order.id));
    registrarEnVentas(fullOrder || order);
    registrados++;
  });

  Logger.log('Listo. ' + registrados + ' pedidos → ' + registrados + '+ filas en Ventas.');
}

function reprocesarPendientes() {
  var url  = 'https://api.tiendanube.com/v1/' + CONFIG.STORE_ID + '/orders?payment_status=paid&per_page=50';
  var resp = UrlFetchApp.fetch(url, {
    headers: {
      'Authentication': 'bearer ' + CONFIG.API_TOKEN,
      'User-Agent': CONFIG.TIENDA_NOMBRE + ' (retiro-automatico)'
    },
    muteHttpExceptions: true
  });
  var orders = JSON.parse(resp.getContentText());
  Logger.log('Pedidos encontrados: ' + orders.length);
  orders.forEach(function(order) {
    if (order.status !== 'cancelled' && !yaFueEnviado(String(order.id))) {
      var partes = separarProductos(order);
      if (partes.digitales.length > 0) registrarEnDigitales(order, partes.digitales);
      if (partes.fisicos.length > 0) {
        Logger.log('Procesando pedido #' + order.number + ' — ' + order.contact_email);
        var ordenFisica = JSON.parse(JSON.stringify(order));
        ordenFisica.products = partes.fisicos;
        procesarPedido(ordenFisica);
      } else {
        Logger.log('Saltando pedido #' + order.number + ' (solo digital)');
      }
    } else {
      Logger.log('Saltando pedido #' + order.number + ' (cancelado o ya enviado)');
    }
  });
  Logger.log('Listo.');
}

function registrarWebhook() {
  var url = 'https://api.tiendanube.com/v1/' + CONFIG.STORE_ID + '/webhooks';
  var payload = JSON.stringify({
    event: 'order/paid',
    url: CONFIG.GAS_URL
  });
  var resp = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    payload: payload,
    headers: {
      'Authentication': 'bearer ' + CONFIG.API_TOKEN,
      'User-Agent': CONFIG.TIENDA_NOMBRE + ' (retiro-automatico)'
    },
    muteHttpExceptions: true
  });
  Logger.log(resp.getResponseCode() + ' → ' + resp.getContentText());
}

// ──────────────────────────────────────────────────────────
// PRECIO SNAPSHOT — alerta por mail cuando cambia precio/costo en TiendaNube

var AUDITLOG_SHEET_ID    = '1rmhUy8dMrV48aCe4BJoayCavSlPtj36oW909m_FWGsY';
var PRECIO_SNAPSHOT_TAB  = 'PrecioSnapshot';
var PRECIO_ALERT_EMAIL   = 'robertson.ine@gmail.com';
var DESPACHANTE_EMAILS   = ['eugeniagem@gmail.com', 'longhi.yuliana@gmail.com'];

function _getPrecioSnapshot() {
  var ss = SpreadsheetApp.openById(AUDITLOG_SHEET_ID);
  var sh = ss.getSheetByName(PRECIO_SNAPSHOT_TAB);
  if (!sh) return { snap: {}, sh: null, ss: ss };
  var data = sh.getDataRange().getValues();
  var snap = {};
  for (var i = 1; i < data.length; i++) {
    var vid = String(data[i][1]);
    snap[vid] = { productoId: String(data[i][0]), sku: data[i][2], nombre: data[i][3],
                  precio: data[i][4], promo: data[i][5], costo: data[i][6], row: i + 1 };
  }
  return { snap: snap, sh: sh, ss: ss };
}

function _ensurePrecioSnapshotTab(ss) {
  var sh = ss.getSheetByName(PRECIO_SNAPSHOT_TAB);
  if (!sh) {
    sh = ss.insertSheet(PRECIO_SNAPSHOT_TAB);
    sh.appendRow(['ProductoID', 'VarianteID', 'SKU', 'Producto', 'Precio', 'PrecioPromo', 'Costo', 'Actualizado']);
    sh.setFrozenRows(1);
    sh.getRange('A1:H1').setFontWeight('bold');
  }
  return sh;
}

function procesarWebhookProducto(productoId) {
  try {
    var url  = 'https://api.tiendanube.com/v1/' + CONFIG.STORE_ID + '/products/' + productoId;
    var resp = UrlFetchApp.fetch(url, { headers: _tnHeaders(), muteHttpExceptions: true });
    if (resp.getResponseCode() !== 200) return;
    var producto  = JSON.parse(resp.getContentText());
    var nombre    = (producto.name && producto.name.es) ? producto.name.es : String(productoId);
    var variantes = producto.variants || [];
    var ctx       = _getPrecioSnapshot();
    var snap      = ctx.snap;
    var ss        = ctx.ss || SpreadsheetApp.openById(AUDITLOG_SHEET_ID);
    var sh        = ctx.sh || _ensurePrecioSnapshotTab(ss);
    var cambios   = [];
    variantes.forEach(function(v) {
      var vid        = String(v.id);
      var sku        = v.sku || '';
      var varNombre  = nombre + (v.values && v.values.length
        ? ' - ' + v.values.map(function(x) { return x.es || String(x); }).join(' / ') : '');
      var precioN    = parseFloat(v.price)               || 0;
      var promoN     = parseFloat(v.promotional_price)   || 0;
      var costoN     = parseFloat(v.cost)                || 0;
      if (snap[vid]) {
        var ant = snap[vid];
        var diffs = [];
        if (Number(ant.precio) !== precioN) diffs.push({ campo: 'Precio',       antes: ant.precio, despues: precioN });
        if (Number(ant.promo)  !== promoN)  diffs.push({ campo: 'Precio promo', antes: ant.promo,  despues: promoN  });
        if (Number(ant.costo)  !== costoN)  diffs.push({ campo: 'Costo',        antes: ant.costo,  despues: costoN  });
        if (diffs.length) cambios.push({ sku: sku, variante: varNombre, diffs: diffs });
        sh.getRange(ant.row, 1, 1, 8).setValues([[String(productoId), vid, sku, varNombre, precioN, promoN, costoN, new Date()]]);
      } else {
        sh.appendRow([String(productoId), vid, sku, varNombre, precioN, promoN, costoN, new Date()]);
      }
    });
    if (cambios.length) _enviarMailCambioPrecio(nombre, cambios);
  } catch(err) {
    Logger.log('procesarWebhookProducto error: ' + err);
  }
}

function _enviarMailCambioPrecio(nombreProducto, cambios) {
  var filas = '';
  cambios.forEach(function(c) {
    c.diffs.forEach(function(d) {
      var skuCell    = '<td style="padding:5px 10px;color:#888;font-size:12px;">' + (c.sku || '') + '</td>';
      var varCell    = '<td style="padding:5px 10px;">' + c.variante + '</td>';
      var campoCell  = '<td style="padding:5px 10px;">' + d.campo + '</td>';
      var antesCell  = '<td style="padding:5px 10px;color:#c0392b;">$' + Number(d.antes).toLocaleString('es-AR') + '</td>';
      var despuesCell= '<td style="padding:5px 10px;color:#27ae60;">$' + Number(d.despues).toLocaleString('es-AR') + '</td>';
      filas += '<tr style="border-bottom:1px solid #f0f0f0;">' + skuCell + varCell + campoCell + antesCell + despuesCell + '</tr>';
    });
  });
  var html = '<div style="font-family:-apple-system,\'Segoe UI\',sans-serif;font-size:14px;color:#333;max-width:600px;">'
    + '<h2 style="color:#2c3e50;margin:0 0 4px;">Cambio de precio detectado</h2>'
    + '<p style="color:#888;margin:0 0 16px;font-size:13px;">' + nombreProducto + '</p>'
    + '<table style="border-collapse:collapse;width:100%;background:#fff;border:1px solid #e8e8e8;">'
    + '<tr style="background:#f7f7f7;"><th style="padding:6px 10px;text-align:left;font-weight:600;">SKU</th>'
    + '<th style="padding:6px 10px;text-align:left;font-weight:600;">Variante</th>'
    + '<th style="padding:6px 10px;text-align:left;font-weight:600;">Campo</th>'
    + '<th style="padding:6px 10px;text-align:left;font-weight:600;">Antes</th>'
    + '<th style="padding:6px 10px;text-align:left;font-weight:600;">Despues</th></tr>'
    + filas + '</table>'
    + '<p style="color:#bbb;font-size:11px;margin-top:12px;">Tienda Diente de Leon</p></div>';
  GmailApp.sendEmail(PRECIO_ALERT_EMAIL, 'Cambio de precio — ' + nombreProducto,
    nombreProducto + ': cambio detectado. Ver el mail en HTML.', { htmlBody: html, name: 'Tienda Diente de Leon' });
}

function _enviarMailCambioPrecioAudit(email, recurso, id, campo, antes, despues) {
  var labelCampo = campo === 'costo' ? 'Costo' : campo === 'precio_promo' ? 'Precio promo' : 'Precio';
  var fila = '<tr style="border-bottom:1px solid #f0f0f0;">'
    + '<td style="padding:5px 10px;color:#888;font-size:12px;">' + id + '</td>'
    + '<td style="padding:5px 10px;">' + labelCampo + '</td>'
    + '<td style="padding:5px 10px;color:#c0392b;">$' + antes + '</td>'
    + '<td style="padding:5px 10px;color:#27ae60;">$' + despues + '</td>'
    + '<td style="padding:5px 10px;color:#888;font-size:12px;">' + email + '</td>'
    + '</tr>';
  var html = '<div style="font-family:-apple-system,\'Segoe UI\',sans-serif;font-size:14px;color:#333;max-width:600px;">'
    + '<h2 style="color:#2c3e50;margin:0 0 16px;">Cambio de ' + labelCampo.toLowerCase() + ' desde el admin</h2>'
    + '<table style="border-collapse:collapse;width:100%;background:#fff;border:1px solid #e8e8e8;">'
    + '<tr style="background:#f7f7f7;">'
    + '<th style="padding:6px 10px;text-align:left;font-weight:600;">SKU / ID</th>'
    + '<th style="padding:6px 10px;text-align:left;font-weight:600;">Campo</th>'
    + '<th style="padding:6px 10px;text-align:left;font-weight:600;">Antes</th>'
    + '<th style="padding:6px 10px;text-align:left;font-weight:600;">Despues</th>'
    + '<th style="padding:6px 10px;text-align:left;font-weight:600;">Por</th></tr>'
    + fila + '</table>'
    + '<p style="color:#bbb;font-size:11px;margin-top:12px;">Tienda Diente de Leon</p></div>';
  GmailApp.sendEmail(PRECIO_ALERT_EMAIL, 'Diente de Leon: Cambio de ' + labelCampo.toLowerCase() + ' — ' + id,
    'SKU ' + id + ': ' + labelCampo + ' ' + antes + ' → ' + despues + ' (por ' + email + ')',
    { htmlBody: html, name: 'Tienda Diente de Leon' });
}

function registrarWebhookProductos() {
  var url      = 'https://api.tiendanube.com/v1/' + CONFIG.STORE_ID + '/webhooks';
  var resp     = UrlFetchApp.fetch(url, { headers: _tnHeaders(), muteHttpExceptions: true });
  var webhooks = JSON.parse(resp.getContentText());
  var gasUrl   = CONFIG.GAS_URL;
  // Borra webhooks de product/updated que apunten a /dev (registrados por error desde el editor)
  if (Array.isArray(webhooks)) {
    webhooks.forEach(function(w) {
      if (w.event === 'product/updated' && w.url && w.url.indexOf('/dev') !== -1) {
        UrlFetchApp.fetch(url + '/' + w.id, { method: 'delete', headers: _tnHeaders(), muteHttpExceptions: true });
        Logger.log('Webhook /dev borrado: ' + w.id);
      }
    });
  }
  // Volver a consultar después del borrado
  var resp2    = UrlFetchApp.fetch(url, { headers: _tnHeaders(), muteHttpExceptions: true });
  var webhooks2 = JSON.parse(resp2.getContentText());
  var yaExiste = Array.isArray(webhooks2) && webhooks2.some(function(w) {
    return w.event === 'product/updated' && w.url === gasUrl;
  });
  if (!yaExiste) {
    var r = UrlFetchApp.fetch(url, { method: 'post', headers: _tnHeaders(),
      payload: JSON.stringify({ event: 'product/updated', url: gasUrl }),
      muteHttpExceptions: true });
    Logger.log('Webhook registrado: ' + r.getResponseCode() + ' ' + r.getContentText());
  } else {
    Logger.log('Webhook product/updated ya existe con URL correcta.');
  }
}

function inicializarPrecioSnapshot() {
  var ss = SpreadsheetApp.openById(AUDITLOG_SHEET_ID);
  var sh = _ensurePrecioSnapshotTab(ss);
  var lastRow = sh.getLastRow();
  if (lastRow > 1) sh.getRange(2, 1, lastRow - 1, 8).clearContent();
  var page = 1;
  var rows = [];
  while (true) {
    var url  = 'https://api.tiendanube.com/v1/' + CONFIG.STORE_ID + '/products?per_page=200&page=' + page;
    var resp = UrlFetchApp.fetch(url, { headers: _tnHeaders(), muteHttpExceptions: true });
    var productos = JSON.parse(resp.getContentText());
    if (!Array.isArray(productos) || !productos.length) break;
    productos.forEach(function(p) {
      var nombre = (p.name && p.name.es) ? p.name.es : String(p.id);
      (p.variants || []).forEach(function(v) {
        var varNombre = nombre + (v.values && v.values.length
          ? ' - ' + v.values.map(function(x) { return x.es || String(x); }).join(' / ') : '');
        rows.push([String(p.id), String(v.id), v.sku || '', varNombre,
                   parseFloat(v.price)||0, parseFloat(v.promotional_price)||0, parseFloat(v.cost)||0, new Date()]);
      });
    });
    if (productos.length < 200) break;
    page++;
  }
  if (rows.length) sh.getRange(2, 1, rows.length, 8).setValues(rows);
  Logger.log('PrecioSnapshot inicializado: ' + rows.length + ' variantes.');
}

// ──────────────────────────────────────────────────────────
// ALERTA ENVIO — mail cuando un pedido es con envio a domicilio

function _normalizarEnvio(order) {
  if (_esEnvioADomicilio(order)) return 'Envio a Domicilio';
  var texto = ((order.shipping_option || '') + ' ' + (order.shipping_carrier_name || '')).toLowerCase();
  if (texto.indexOf('primaria')   !== -1) return 'Retira por Primaria';
  if (texto.indexOf('secundaria') !== -1 || texto.indexOf('secu') !== -1) return 'Retira por Secundaria';
  if (texto.indexOf('vacacion')   !== -1) return 'Retira por Centro Vacaciones';
  return order.shipping_option || order.shipping_carrier_name || '';
}

function _esEnvioADomicilio(order) {
  // Para envíos personalizados (retiro en tienda), shipping_carrier_name puede venir vacío
  // y el nombre real ("Retiro por Tienda Escuela Primaria") llega en shipping_option
  var carrier = (order.shipping_carrier_name || '').toLowerCase();
  var option  = (order.shipping_option || '').toLowerCase();
  var texto   = carrier + ' ' + option;
  Logger.log('[envio] orden #' + order.number + ' carrier="' + carrier + '" option="' + option + '" min_days=' + order.shipping_min_days);
  if (texto.indexOf('retiro') !== -1 || texto.indexOf('pickup') !== -1 || texto.indexOf('dandelion') !== -1 || texto.indexOf('escuela') !== -1 || texto.indexOf('vacacion') !== -1) return false;
  return (order.shipping_min_days || 0) > 0;
}

function _envioYaNotificado(orderId) {
  return CacheService.getScriptCache().get('envio_' + orderId) !== null;
}
function _marcarEnvioNotificado(orderId) {
  CacheService.getScriptCache().put('envio_' + orderId, '1', 60 * 60 * 72);
}

function _fgpParaMarca(brand) {
  var brandUp = (brand || '').toUpperCase();
  var vistos  = {};
  var result  = [];
  Object.keys(AUTH_EMAILS).forEach(function(email) {
    var u = AUTH_EMAILS[email];
    if (u.role !== 'FGP' || !u.proveedores || !u.proveedores.length) return;
    var coincide = u.proveedores.some(function(p) { return p.toUpperCase() === brandUp; });
    if (coincide && !vistos[u.name]) { vistos[u.name] = true; result.push({ email: email, name: u.name }); }
  });
  return result;
}

function procesarOrdenConEnvio(order) {
  try {
    var items = order.products || [];
    var marcasVistas = {};
    var fgpsCC = {};
    items.forEach(function(item) {
      var marca = fetchMarcaDeProducto(String(item.product_id));
      if (marca && !marcasVistas[marca]) {
        marcasVistas[marca] = true;
        _fgpParaMarca(marca).forEach(function(f) { fgpsCC[f.email] = f.name; });
      }
    });
    var ccEmails = Object.keys(fgpsCC);
    _enviarMailOrdenConEnvio(order, ccEmails);
  } catch(err) {
    Logger.log('procesarOrdenConEnvio error: ' + err);
  }
}

function _enviarMailOrdenConEnvio(order, ccEmails, testTo) {
  var num     = order.number || order.id;
  var cliente = order.contact_name || order.customer && (order.customer.first_name + ' ' + order.customer.last_name) || 'Sin nombre';
  var emailCliente = order.contact_email || '';
  var addr    = order.shipping_address || {};
  var linea1  = [addr.name, addr.address, addr.floor].filter(Boolean).join(' ');
  var linea2  = [addr.city, addr.province, addr.zipcode].filter(Boolean).join(', ');
  var carrier = order.shipping_carrier_name || 'Correo';
  var items   = order.products || [];
  var filasProd = items.map(function(p) {
    return '<tr style="border-bottom:1px solid #eee;">'
      + '<td style="padding:7px 12px;">' + (p.name || '') + '</td>'
      + '<td style="padding:7px 12px;text-align:center;">' + (p.quantity || 1) + '</td>'
      + '<td style="padding:7px 12px;text-align:right;">$' + Number(p.price || 0).toLocaleString('es-AR') + '</td></tr>';
  }).join('');
  var total = items.reduce(function(s, p) { return s + (parseFloat(p.price) || 0) * (p.quantity || 1); }, 0);

  var envionubeUrl = 'https://tiendadientedeleon.mitiendanube.com/admin/apps/envionube/ar#/dashboard';
  var adminUrl     = 'https://escuela-dandelion.github.io/Comision-Recursos/admin.html';

  var instructivo =
      '<div style="background:#f0f7e6;border-left:4px solid #3a7d44;border-radius:0 6px 6px 0;padding:14px 18px;margin-bottom:20px;">'
    + '<p style="margin:0 0 10px;font-weight:700;color:#3a7d44;font-size:15px;">Pasos a seguir</p>'
    + '<table style="border-collapse:collapse;width:100%;">'
    + '<tr style="vertical-align:top;">'
    + '  <td style="padding:6px 10px 6px 0;width:28px;font-size:17px;">1.</td>'
    + '  <td style="padding:6px 0;">'
    + '    <strong>Yuliana</strong> <span style="color:#888;font-size:12px;">Emisora de Etiqueta</span><br>'
    + '    Generar la etiqueta en EnvioNube y descargar el PDF<br>'
    + '    <a href="' + envionubeUrl + '" style="color:#3a7d44;font-size:13px;">Ir a EnvioNube &rarr;</a>'
    + '  </td>'
    + '</tr>'
    + '<tr style="vertical-align:top;">'
    + '  <td style="padding:6px 10px 6px 0;font-size:17px;">2.</td>'
    + '  <td style="padding:6px 0;">'
    + '    <strong>Yuliana</strong> <span style="color:#888;font-size:12px;">Emisora de Etiqueta</span><br>'
    + '    Adjuntar el PDF en el panel de Ventas (Orden #' + num + ') &rarr; menu &#8943; &rarr; Adjuntar etiqueta<br>'
    + '    <a href="' + adminUrl + '" style="color:#3a7d44;font-size:13px;">Ir al panel de Ventas &rarr;</a>'
    + '  </td>'
    + '</tr>'
    + '<tr style="vertical-align:top;">'
    + '  <td style="padding:6px 10px 6px 0;font-size:17px;">3.</td>'
    + '  <td style="padding:6px 0;">'
    + '    <strong>Eugenia</strong> <span style="color:#888;font-size:12px;">Despachante</span><br>'
    + '    Imprimir la etiqueta desde Ventas (Orden #' + num + ') &rarr; menu &#8943; &rarr; Imprimir etiqueta'
    + '  </td>'
    + '</tr>'
    + '<tr style="vertical-align:top;">'
    + '  <td style="padding:6px 10px 6px 0;font-size:17px;">4.</td>'
    + '  <td style="padding:6px 0;">'
    + '    <strong>Eugenia</strong> <span style="color:#888;font-size:12px;">Despachante</span><br>'
    + '    Armar el paquete y despacharlo por Correo'
    + '  </td>'
    + '</tr>'
    + '</table>'
    + '</div>';

  var ventasUrl = 'https://escuela-dandelion.github.io/Comision-Recursos/admin.html?view=ventas';

  var html =
      '<div style="font-family:-apple-system,\'Segoe UI\',sans-serif;font-size:14px;color:#333;max-width:600px;">'
    + '<div style="text-align:center;padding:20px 0 16px;">'
    + '  <img src="' + LOGO_B64 + '" style="max-width:180px;width:55%" alt="Tienda Diente de Leon">'
    + '</div>'
    + '<h2 style="color:#3a7d44;margin:0 0 4px;font-size:18px;">Nuevo pedido con envio a domicilio</h2>'
    + '<p style="color:#888;margin:0 0 20px;font-size:13px;">Orden #' + num + ' — ' + carrier + '</p>'
    + '<table style="border-collapse:collapse;width:100%;margin-bottom:16px;border:1px solid #e5e5e5;border-radius:6px;">'
    + '<tr style="background:#3a7d44;"><th style="padding:8px 12px;text-align:left;color:#fff;font-weight:600;">Producto</th><th style="padding:8px 12px;color:#fff;font-weight:600;">Cant.</th><th style="padding:8px 12px;text-align:right;color:#fff;font-weight:600;">Precio</th></tr>'
    + filasProd
    + '<tr style="border-top:2px solid #e5e5e5;"><td colspan="2" style="padding:8px 12px;font-weight:700;text-align:right;">Total</td><td style="padding:8px 12px;font-weight:700;text-align:right;">$' + total.toLocaleString('es-AR') + '</td></tr>'
    + '</table>'
    + '<table style="border-collapse:collapse;width:100%;margin-bottom:20px;background:#fafafa;border:1px solid #e5e5e5;border-radius:6px;">'
    + '<tr><td style="padding:8px 14px;font-weight:600;width:110px;color:#555;">Cliente</td><td style="padding:8px 14px;">' + cliente + (emailCliente ? '<br><span style="color:#888;font-size:12px;">' + emailCliente + '</span>' : '') + '</td></tr>'
    + '<tr style="border-top:1px solid #eee;"><td style="padding:8px 14px;font-weight:600;color:#555;">Direccion</td><td style="padding:8px 14px;">' + linea1 + (linea2 ? '<br><span style="color:#666;">' + linea2 + '</span>' : '') + '</td></tr>'
    + '<tr style="border-top:1px solid #eee;"><td style="padding:8px 14px;font-weight:600;color:#555;">Correo</td><td style="padding:8px 14px;">' + carrier + '</td></tr>'
    + '</table>'
    + instructivo.replace(adminUrl, ventasUrl)
    + '<p style="color:#bbb;font-size:11px;margin-top:16px;text-align:center;">Tienda Diente de Leon</p>'
    + '</div>';

  var to = testTo || DESPACHANTE_EMAILS.join(',');
  var allCc = (testTo ? [] : [PRECIO_ALERT_EMAIL]).concat(ccEmails).filter(function(e, i, a) { return a.indexOf(e) === i; });
  var opts = { htmlBody: html, name: 'Tienda Diente de Leon', from: 'tiendavirtual.dientedeleon@gmail.com' };
  if (allCc.length) opts.cc = allCc.join(',');
  GmailApp.sendEmail(to, 'Envio a domicilio — Orden #' + num,
    'Orden #' + num + ' de ' + cliente + '. 1) Yuliana: generar etiqueta en EnvioNube ' + envionubeUrl + '  2) Yuliana: adjuntar PDF en panel Ventas  3) Eugenia: imprimir etiqueta y despachar por Correo.', opts);
}

function testMailEnvioDomicilio() {
  var fakeOrder = {
    number: 961,
    id: '2159249981',
    contact_name: 'Ana Carolina Graf',
    contact_email: 'ana.graf@ejemplo.com',
    shipping_carrier_name: 'EnvioNube',
    shipping_min_days: 3,
    shipping_address: {
      name: 'Ana Carolina Graf',
      address: 'Av. Siempreviva 742',
      floor: '',
      city: 'Córdoba',
      province: 'Córdoba',
      zipcode: '5000'
    },
    products: [
      { name: 'Yerba Mate Yemari 500g', quantity: 2, price: 1800 },
      { name: 'Miel La Yaya 500g', quantity: 1, price: 3200 }
    ]
  };
  _enviarMailOrdenConEnvio(fakeOrder, [], PRECIO_ALERT_EMAIL);
  Logger.log('Mail de prueba enviado a ' + PRECIO_ALERT_EMAIL);
}

// ──────────────────────────────────────────────────────────
// AUTH API — validación liviana por email (sin cargar datos)
// ──────────────────────────────────────────────────────────

function apiAuthEmail(email) {
  if (!email) return { ok: false, error: 'Email requerido.' };
  var user = AUTH_EMAILS[email.toLowerCase().trim()];
  if (!user) return { ok: false, error: 'Email no autorizado.' };
  var marcas = _marcasDeProveedores(user);
  return { ok: true, role: user.role, name: user.name, marcas: marcas.length > 0 ? marcas : null };
}

// ──────────────────────────────────────────────────────────
// APORTES PÚBLICOS — solo datos agregados, sin info personal
// ──────────────────────────────────────────────────────────

function apiAportes() {
  try {
    var ss    = SpreadsheetApp.openById(CONFIG.VENTAS_SHEET_ID);
    var sheet = ss.getSheetByName('Ventas');
    var data  = sheet.getDataRange().getValues();
    if (data.length <= 1) return { ok: true, rows: [] };

    var rows = [];
    for (var i = 1; i < data.length; i++) {
      var row   = data[i];
      var fecha = row[0] instanceof Date ? row[0] : null;
      var mes   = fecha ? (fecha.getFullYear() + '-' + ('0' + (fecha.getMonth()+1)).slice(-2)) : '';
      var grado = normalizarGradoGAS(String(row[21] || row[11] || '').trim());
      if (!mes || !grado || grado === '(Sin observaciones)') continue;
      var aporte = parseFloat(row[20]) || 0;
      if (aporte <= 0) continue;
      rows.push({
        mes:          mes,
        grado:        grado,
        aporte_grado: Math.round(aporte * 100) / 100,
        cantidad:     parseInt(row[7]) || 0
      });
    }
    return { ok: true, rows: rows };
  } catch(e) {
    Logger.log('Error en apiAportes: ' + e);
    return { ok: false, error: 'Error al cargar datos.' };
  }
}

// ──────────────────────────────────────────────────────────
// DASHBOARD API
// ──────────────────────────────────────────────────────────

function apiDashboard(email) {
  if (!email) return { ok: false, error: 'Email no autorizado.' };
  var authUser = AUTH_EMAILS[email.toLowerCase().trim()];
  if (!authUser) return { ok: false, error: 'Email no autorizado.' };
  var userRole = authUser.role || 'staff';

  var ss    = SpreadsheetApp.openById(CONFIG.VENTAS_SHEET_ID);
  var sheet = ss.getSheetByName('Ventas');
  var data  = sheet.getDataRange().getValues();
  if (data.length <= 1) {
    return { ok: true, rows: [], retiros_map: {}, meses_todos: [], total_pedidos: 0, total_pesos: 0, total_costo: 0, actualizado: new Date().toLocaleString('es-AR') };
  }

  // Leer BD Compradores para celular (email → phone)
  var phoneMap = {};
  try {
    var bdData = getBDCompradores().getDataRange().getValues();
    for (var bi = 1; bi < bdData.length; bi++) {
      var bEmail = String(bdData[bi][0] || '').toLowerCase().trim();
      var bPhone = String(bdData[bi][4] || '').trim();
      if (bEmail && bPhone) phoneMap[bEmail] = bPhone;
    }
  } catch(e) {}

  // Columnas: 0=Fecha,1=Pedido#,2=IDInt,3=Nombre,4=Email,5=Producto,6=SKU,7=Cantidad,8=PrecioU,9=SubtotalBruto,10=TotPedido,11=Comentarios,12=Marca,13=CostoUnitario,14=TotalPagadoLinea,15=NetoLinea,20=AporteGrado,21=GradoDestino
  var rows       = [];
  var mesesSet   = {};
  var pedidosSet = {};
  var totalPesos = 0;
  var totalCosto = 0;
  var totalAporte = 0;

  for (var r = 1; r < data.length; r++) {
    var row        = data[r];
    var fecha      = row[0] ? new Date(row[0]) : null;
    var pedido     = String(row[1] || '');
    var nombre     = String(row[3] || 'Sin nombre');
    var email      = String(row[4] || '');
    var producto   = String(row[5] || '');
    var cantidad   = parseInt(row[7]) || 1;
    var subtotalBrutoLinea  = parseFloat(row[9])  || 0;
    var totalPedido         = parseFloat(row[10]) || 0;
    var comentario          = String(row[11] || '').trim();
    var proveedor           = String(row[12] || '').trim();
    var marcaRaw            = String(row[24] || '').trim(); // col Y (índice 24)
    var totalPagadoLinea    = parseFloat(row[14]) || subtotalBrutoLinea;
    var netoLinea           = parseFloat(row[15]) || totalPagadoLinea;
    var feeProcesamiento    = parseFloat(row[16]) || 0;
    var orderDiscount       = parseFloat(row[18]) || 0;
    var aporteGrado         = parseFloat(row[20]) || 0;
    var mes         = fecha ? (fecha.getFullYear() + '-' + ('0' + (fecha.getMonth()+1)).slice(-2)) : '';
    var gradoNorm   = normalizarGradoGAS(comentario);
    var grado       = (gradoNorm && gradoNorm !== '(Sin observaciones)') ? gradoNorm : '(Sin observaciones)';

    var costoUnit  = parseFloat(row[13]) || 0;
    var costoLinea = costoUnit * cantidad;
    totalCosto    += costoLinea;
    totalAporte   += aporteGrado;

    if (mes) mesesSet[mes] = true;
    if (pedido && !pedidosSet[pedido]) {
      totalPesos += totalPedido;
    }
    if (pedido) pedidosSet[pedido] = true;

    rows.push({
      fecha:               fecha ? fecha.toLocaleDateString('es-AR') : '',
      fechaHora:           fecha ? (('0'+fecha.getDate()).slice(-2)+'/'+('0'+(fecha.getMonth()+1)).slice(-2)+'/'+String(fecha.getFullYear()).slice(-2)+' '+('0'+fecha.getHours()).slice(-2)+':'+('0'+fecha.getMinutes()).slice(-2)) : '',
      mes:                 mes,
      pedido:              pedido,
      familia:             nombre,
      email:               email,
      producto:            producto,
      proveedor:           proveedor,
      marca:               marcaRaw,
      cantidad:            cantidad,
      total_linea:         Math.round(subtotalBrutoLinea * 100) / 100,
      total_pagado_linea:  Math.round(totalPagadoLinea * 100) / 100,
      neto_linea:          Math.round(netoLinea * 100) / 100,
      fee_procesamiento:   Math.round(feeProcesamiento * 100) / 100,
      order_discount:      Math.round(orderDiscount * 100) / 100,
      costo_linea:         Math.round(costoLinea * 100) / 100,
      grado:               grado,
      aporte_grado:        Math.round(aporteGrado * 100) / 100,
      phone:               phoneMap[String(row[4] || '').toLowerCase().trim()] || ''
    });
  }

  // Mapa pedido# → estado de entrega (leemos el mismo SS que ya abrimos)
  var retirosMap = {}, retirosNotasMap = {};
  try {
    var rSheet = ss.getSheetByName('Retiros');
    if (rSheet) {
      var rData = rSheet.getDataRange().getValues();
      for (var ri = 1; ri < rData.length; ri++) {
        var rNum = String(rData[ri][1] || '');
        var rEst = String(rData[ri][7] || '');
        if (rNum) {
          if (rEst.indexOf('ENTREGADO') !== -1) retirosMap[rNum] = 'Entregado';
          else if (rEst.indexOf('ENTREGA PARCIAL') !== -1) {
            retirosMap[rNum] = 'Parcial';
            var rNotas = String(rData[ri][9] || '');
            if (rNotas) retirosNotasMap[rNum] = rNotas;
          }
        }
      }
    }
  } catch(e) { Logger.log('Error leyendo Retiros en apiDashboard: ' + e); }

  // fgp_list: solo para ADMINs — permite impersonar FGPs en el frontend
  var fgpList = null;
  if (userRole === 'ADMIN') {
    fgpList = [];
    var emailsFGP = Object.keys(AUTH_EMAILS);
    for (var fi = 0; fi < emailsFGP.length; fi++) {
      var u = AUTH_EMAILS[emailsFGP[fi]];
      if ((u.role === 'FGP' || u.role === 'FGP_EXT') && u.proveedores && u.proveedores.length > 0) {
        // Deduplicar por nombre (varios emails del mismo FGP)
        var yaExiste = fgpList.some(function(x) { return x.name === u.name; });
        if (!yaExiste) fgpList.push({ name: u.name, proveedores: u.proveedores, email: emailsFGP[fi] });
      }
    }
    fgpList.sort(function(a, b) { return a.name.localeCompare(b.name); });
  }

  return {
    ok:            true,
    role:          userRole,
    name:          authUser.name || '',
    proveedores:   authUser.proveedores || [],
    fgp_list:      fgpList,
    rows:          rows,
    retiros_map:       retirosMap,
    retiros_notas_map: retirosNotasMap,
    meses_todos:   Object.keys(mesesSet).sort(),
    total_pedidos: Object.keys(pedidosSet).length,
    total_pesos:   Math.round(totalPesos * 100) / 100,
    total_costo:   Math.round(totalCosto * 100) / 100,
    total_aporte:  Math.round(totalAporte * 100) / 100,
    actualizado:   new Date().toLocaleString('es-AR')
  };
}

// ═══════════════════════════════════════════════════════════
//  MARCA → PROVEEDOR
//  Cubre nombres viejos del Sheet y nombres nuevos de TiendaNube
// ═══════════════════════════════════════════════════════════
var MARCA_A_PROVEEDOR = {
  // Tienda Limón — nombre actual y variantes históricas
  'TIENDA LIMÓN':             'Tienda Limón',
  'TIENDA LIMON':             'Tienda Limón',
  'EL ARISTEO':               'Tienda Limón',
  'ARISTEO':                  'Tienda Limón',
  'BENDITA LLUVIA':           'Tienda Limón',
  'CALANDRI':                 'Tienda Limón',
  // El Maiten
  'EL MAITEN':                'El Maiten',
  'GRANOLA':                  'El Maiten',
  // BioSalud — variantes históricas del nombre
  'MIX Y FRUTOS SECOS':       'BioSalud',
  'MIX DE FRUTOS SECOS':      'BioSalud',
  'MIX & FRUTOS SECOS':       'BioSalud',
  'FRUTOS SECOS':             'BioSalud',
  'BIOSALUD':                 'BioSalud',
  // Sol de Oro
  'SOL DE PAPEL':             'Sol de Oro',
  // Guardianes
  'GUARDIANES COLMENA':       'Guardianes de la Colmena',
  'GUARDIANES DE LA COLMENA': 'Guardianes de la Colmena',
  // Carlos Villegas
  'TALLER':                   'Carlos Villegas',
  // Pajarito Amarillo
  'PAJARITO AMARILLO':        'Pajarito Amarillo',
  'PIZZA':                    'Pajarito Amarillo',
  // Resto
  'YEMARI':                   'Yemari',
  'CABALLO NEGRO':            'Caballo Negro',
  'LA YAYA':                  'La Yaya',
  'GROEN':                    'Groen',
  'ODDIS':                    'Oddis',
  'PARAISA':                  'Paraisa',
  'NAZARENO':                 'Nazareno',
};

function marcaToProveedor(marca) {
  return MARCA_A_PROVEEDOR[(marca || '').trim().toUpperCase()] || null;
}

// Dado un usuario con .proveedores (nuevo esquema), devuelve el array de brand names de TiendaNube
function _marcasDeProveedores(user) {
  if (user.marcas && user.marcas.length > 0) return user.marcas;
  if (!user.proveedores || user.proveedores.length === 0) return [];
  var marcas = [];
  Object.keys(MARCA_A_PROVEEDOR).forEach(function(brand) {
    if (user.proveedores.indexOf(MARCA_A_PROVEEDOR[brand]) !== -1) {
      marcas.push(brand);
    }
  });
  return marcas;
}

// ═══════════════════════════════════════════════════════════
//  AUTH — admin.html
// ═══════════════════════════════════════════════════════════

// Lista blanca de emails con su rol
// FGP: campo 'proveedores' (array de nombres de proveedor)
var AUTH_EMAILS = {
  'robertson.ine@gmail.com':    { role: 'ADMIN', name: 'Inés' },
  'longhi.yuliana@gmail.com':        { role: 'ADMIN', name: 'Yuliana' },
  'yuliana.longhi@dandelion.edu.ar': { role: 'ADMIN', name: 'Yuliana' },
  'amandabenedi@gmail.com':          { role: 'FGP', name: 'Amanda', proveedores: [] },
  'lourdelcastillo@gmail.com':       { role: 'FGP', name: 'Luli',   proveedores: ['La Yaya','Oddis'] },
  'belen.ravaza@dandelion.edu.ar':   { role: 'FGP', name: 'Belén',  proveedores: [] },
  'avilaclaudio1905@gmail.com':      { role: 'referente', name: 'Claudio' },
  'inesitavasquezoliva@gmail.com':   { role: 'referente', name: 'Inés' },
  'pialucarno@gmail.com':            { role: 'ADMIN', name: 'Pía' },
  'elinapipino8@gmail.com':          { role: 'referente', name: 'Elina' },
  'paola@bodegatres.com.ar':         { role: 'referente', name: 'Paola' },
  'monicachesta@gmail.com':          { role: 'FGP',   name: 'Monica', proveedores: ['La Yaya','Guardianes de la Colmena','Groen','Oddis','Yemari','Caballo Negro'] },
  'lmdestefano@dandelion.edu.ar':    { role: 'FGP',   name: 'Lucas',  proveedores: ['Yemari','Caballo Negro','Sol de Oro'] },
  'lmdestefano@gmail.com':           { role: 'FGP',   name: 'Lucas',  proveedores: ['Yemari','Caballo Negro','Sol de Oro'] },
  'delfinasalvettilarrea@gmail.com': { role: 'referente', name: 'Delfina' },
  'jdiaz.elencuentro@gmail.com':     { role: 'referente', name: 'Juan' },
  'karytramitesescolares@gmail.com': { role: 'referente', name: 'Karina' },
  'dominguezgabydl@gmail.com':       { role: 'referente', name: 'Gaby' },
  'yaninafuentes33@gmail.com':       { role: 'referente', name: 'Yana' },
  'ariasgibertsabina@gmail.com':     { role: 'referente', name: 'Sabi' },
  'dolo.dominguez@dandelion.edu.ar': { role: 'referente', name: 'Dolo' },
  'francoalini@gmail.com':           { role: 'FGP',   name: 'Franco', proveedores: ['Nazareno'] },
  'maximiliano.contreras@dandelion.edu.ar': { role: 'DESPACHANTE', name: 'Maximiliano' },
  'eugeniagem@gmail.com':                  { role: 'DESPACHANTE', name: 'Eugenia' },
  'leilaremedi1@gmail.com':                 { role: 'FGP_DIG',   name: 'Leila' },
  'tiendalimon.natural@gmail.com':          { role: 'FGP_EXT',   name: 'Natalia', proveedores: ['Tienda Limón'] },
  'dominguez.dolo@gmail.com':               { role: 'FGP_EXT',   name: 'Dolo',    proveedores: ['Sol de Oro'] }
  // DESPACHANTE: accede a Ventas → Envio a Domicilio y puede generar etiquetas Envia.com
  // Agregar aqui: 'email@ejemplo.com': { role: 'DESPACHANTE', name: 'Nombre' }
};

// Verificar Google Sign-In — devuelve {ok, role, name, proveedores}
function apiVerificarEmail(email) {
  email = email.toLowerCase().trim();
  var user = AUTH_EMAILS[email];
  if (!user) return { ok: false, error: 'Email no autorizado' };
  return { ok: true, role: user.role, name: user.name, proveedores: user.proveedores || null };
}

// Mapeo staff → grado
var STAFF_GRADOS = {
  'Yuliana.Longhi ':  'Jardín',
  'Ines.Robertson':   '4to',
  'Delfina.Salvetti': '6to',
  'Dolo.Dominguez':   '2do',
  'Gaby.Dominguez':   '5to',
  'Juan.Diaz':        '8vo',
  'Karina':           '7mo',
  'Monica.Chesta':    'Maestros/Docentes',
  'Paola':            '2do',
  'Pia':              '11vo',
  'Sabi':             '9no',
  'Yana':             '5to',
  'Elina':            '3ro',
  'Claudio':          'Tiendita'
};

function staffToGrado(staffKey) {
  if (!staffKey) return '';
  var k = staffKey.trim();
  if (STAFF_GRADOS[k + ' '] !== undefined) return STAFF_GRADOS[k + ' '];
  if (STAFF_GRADOS[k] !== undefined) return STAFF_GRADOS[k];
  // buscar por nombre parcial
  var keys = Object.keys(STAFF_GRADOS);
  for (var i = 0; i < keys.length; i++) {
    if (keys[i].trim().toLowerCase() === k.toLowerCase()) return STAFF_GRADOS[keys[i]];
  }
  return '';
}

// ── RETIROS CON ESTADO ENTREGADO/PENDIENTE ───────────────────
function getRetirosData(estadoFiltro, diasFiltro) {
  var cacheKey = _retirosCacheKey(estadoFiltro, diasFiltro);
  try {
    var cached = CacheService.getScriptCache().get(cacheKey);
    if (cached) return JSON.parse(cached);
  } catch(e) {}

  var ss    = SpreadsheetApp.openById(CONFIG.VENTAS_SHEET_ID);

  // Construir mapa pedido# → set de proveedores desde el sheet Ventas (col M)
  var proveedoresMap = {};
  try {
    var ventasSheet = ss.getSheetByName('Ventas');
    if (ventasSheet) {
      var vData = ventasSheet.getDataRange().getValues();
      for (var v = 1; v < vData.length; v++) {
        var pedNum    = String(vData[v][1]  || '');
        var colM      = String(vData[v][12] || '').trim();
        var proveedor = marcaToProveedor(colM.toUpperCase()) || colM;
        if (!pedNum || !proveedor) continue;
        if (!proveedoresMap[pedNum]) proveedoresMap[pedNum] = {};
        proveedoresMap[pedNum][proveedor] = true;
      }
    }
  } catch(e) {}

  // Construir mapa email → phone desde BD Compradores (col A=email, col E=phone)
  var phoneMapRet = {};
  try {
    var bdSS = SpreadsheetApp.openById('1qsq48RpQbOYpbMp_qZRClrlJrMQ7JkgCEo_I5LS5hWk');
    var bdData = bdSS.getSheetByName('Hoja 1').getDataRange().getValues();
    for (var bi = 1; bi < bdData.length; bi++) {
      var bEmail = String(bdData[bi][0] || '').toLowerCase().trim();
      var bPhone = String(bdData[bi][4] || '').trim();
      if (bEmail && bPhone) phoneMapRet[bEmail] = bPhone;
    }
  } catch(e) {}

  var sheet = ss.getSheetByName('Retiros');
  if (!sheet) return [];
  var data = sheet.getDataRange().getValues();
  var rows = [];
  for (var i = 1; i < data.length; i++) {
    var row    = data[i];
    if (!row[0]) continue;
    var estado        = String(row[7] || '');
    var entregado     = estado.indexOf('ENTREGADO') !== -1;
    var esParcial     = estado.indexOf('ENTREGA PARCIAL') !== -1;
    var fechaEntrega  = entregado ? estado.replace('ENTREGADO ✓ — ', '').trim() : '';
    var staffRaw      = String(row[8] || '').trim();                   // 'Juan.Diaz' — para lookup de grado
    var staff         = staffRaw.replace('.', ' ');                    // 'Juan Diaz' — para mostrar
    var fechaPedido   = '';
    try { fechaPedido = row[6] ? Utilities.formatDate(new Date(row[6]), 'America/Argentina/Cordoba', 'dd/MM/yyyy') : ''; } catch(e) {}
    // Filtro por estado
    if (estadoFiltro && estadoFiltro !== entregado ? 'Entregado' : 'Pendiente') {
      if (estadoFiltro === 'Pendiente' && entregado) continue;
      if (estadoFiltro === 'Entregado' && !entregado) continue;
    }
    // Filtro por días (solo para Entregado)
    if (diasFiltro > 0 && entregado) {
      var fechaRow = row[6] ? new Date(row[6]) : null;
      if (fechaRow) {
        var limite = new Date();
        limite.setDate(limite.getDate() - diasFiltro);
        if (fechaRow < limite) continue;
      }
    }
    rows.push({
      id:           String(row[0]),
      numero:       row[1],
      nombre:       String(row[2] || ''),
      email:        String(row[3] || ''),
      productos:    String(row[4] || ''),
      total:        String(row[5] || ''),
      fecha:        fechaPedido,
      estado:       entregado ? 'Entregado' : (esParcial ? 'Parcial' : 'Pendiente'),
      parcial:      esParcial,
      fechaEntrega: fechaEntrega,
      staff:        staff,
      grado:         staffToGrado(staffRaw) || String(row[10] || '').trim(),
      notas:         String(row[9] || ''),
      discount:      parseFloat(row[11] || 0),
      discount_type: String(row[12] || ''),
      envio:         String(row[13] || ''),
      tracking:      String(row[14] || ''),
      labelUrl:      String(row[15] || ''),
      shipmentId:    String(row[16] || ''),
      colectaDate:   String(row[17] || ''),
      trackUrl:      row[14] ? 'https://envia.com/rastreo?label=' + row[14] + '&cntry_code=ar' : '',
      proveedores:   Object.keys(proveedoresMap[String(row[1] || '')] || {}),
      phone:         phoneMapRet[String(row[3] || '').toLowerCase().trim()] || ''
    });
  }
  var result = rows.reverse();
  try { CacheService.getScriptCache().put(cacheKey, JSON.stringify(result), 180); } catch(e) {}
  return result;
}

// ─────────────────────────────────────────────────────────────
//  BACKFILL ENVIO — rellena col 14 (Envio) en filas históricas de Retiros
// ─────────────────────────────────────────────────────────────
function backfillEnvioRetirosDryRun() { backfillEnvioRetiros(true); }

// Diagnosticar una orden específica: ver qué campos de envío devuelve TiendaNube
// Uso: cambiar el número al ID interno de la orden en col A del sheet Retiros
function diagnosticarEnvioOrden() {
  var ORDEN_ID = '794'; // ← cambiar por el ID interno (col A del sheet Retiros, no el número de pedido)
  var order = fetchOrder(ORDEN_ID);
  if (!order) { Logger.log('No se pudo obtener la orden ' + ORDEN_ID); return; }
  Logger.log('carrier_name: "' + order.shipping_carrier_name + '"');
  Logger.log('shipping_option: "' + order.shipping_option + '"');
  Logger.log('min_days: ' + order.shipping_min_days);
  Logger.log('max_days: ' + order.shipping_max_days);
  Logger.log('esEnvioADomicilio: ' + _esEnvioADomicilio(order));
  Logger.log('normalizarEnvio: "' + _normalizarEnvio(order) + '"');
}

function backfillEnvioRetiros(dryRun) {
  var ss    = SpreadsheetApp.openById(CONFIG.VENTAS_SHEET_ID);
  var sheet = ss.getSheetByName('Retiros');
  if (!sheet) { Logger.log('No existe el sheet Retiros'); return; }
  var data  = sheet.getDataRange().getValues();
  var count = 0;
  for (var i = 1; i < data.length; i++) {
    var row = data[i];
    if (!row[0]) continue;
    var valorActual = String(row[13] || '').trim();
    if (valorActual === 'Retira por Primaria' || valorActual === 'Retira por Secundaria') continue; // ya está bien normalizado
    var orderId = String(row[0]);
    try {
      var order = fetchOrder(orderId);
      if (!order) { Logger.log('No se pudo obtener orden ' + orderId); continue; }
      var envio = _normalizarEnvio(order);
      Logger.log((dryRun ? '[DRY] ' : '') + 'fila ' + (i+1) + ' pedido#' + row[1] + ' → "' + envio + '"');
      if (!dryRun) sheet.getRange(i + 1, 14).setValue(envio);
      count++;
      Utilities.sleep(400); // evitar 429
    } catch(err) {
      Logger.log('Error fila ' + (i+1) + ': ' + err);
    }
  }
  Logger.log('backfillEnvioRetiros: ' + count + ' fila(s) ' + (dryRun ? '(dry run)' : 'actualizadas'));
}

// ─────────────────────────────────────────────────────────────
//  REENVIAR QR — regenera y reenvía a todas las órdenes PENDIENTE
//  Usar cuando cambió QR_SECRET y los QRs viejos quedaron inválidos.
//  Corré desde el editor — no requiere redeploy.
// ─────────────────────────────────────────────────────────────
function reenviarQRsPendientes() {
  // Solo reenvía órdenes de los últimos DIAS_MAX días para evitar mandar históricos
  var DIAS_MAX = 30;
  var hoy      = new Date();
  var sheet    = getSheet();
  var data     = sheet.getDataRange().getValues();
  var enviados = 0;
  var errores  = 0;
  var omitidos = 0;

  for (var i = 1; i < data.length; i++) {
    var row    = data[i];
    var estado = String(row[7] || '').toUpperCase();
    if (estado.indexOf('PENDIENTE') === -1) continue;

    var fecha = row[6] ? new Date(row[6]) : null;
    if (!fecha || (hoy - fecha) > DIAS_MAX * 24 * 60 * 60 * 1000) {
      omitidos++;
      continue;
    }

    var orderId = String(row[0] || '');
    var email   = String(row[3] || '');
    var nombre  = String(row[2] || '').split(' ')[0] || 'Familia';
    if (!orderId || !email) continue;

    try {
      // Buscar la orden en TiendaNube para tener datos completos
      var resp  = UrlFetchApp.fetch(
        'https://api.tiendanube.com/v1/' + CONFIG.STORE_ID + '/orders/' + orderId,
        { headers: { 'Authentication': 'bearer ' + CONFIG.API_TOKEN,
                     'User-Agent': 'DienteDeLeon/1.0' },
          muteHttpExceptions: true }
      );
      if (resp.getResponseCode() !== 200) {
        Logger.log('❌ No se pudo obtener orden ' + orderId + ' — HTTP ' + resp.getResponseCode());
        errores++;
        continue;
      }
      var order = JSON.parse(resp.getContentText());

      var token     = generarToken(orderId);
      var verifyUrl = 'https://escuela-dandelion.github.io/Comision-Recursos/admin.html?view=qr&id='
                      + encodeURIComponent(orderId) + '&token=' + encodeURIComponent(token);
      var qrApiUrl  = 'https://api.qrserver.com/v1/create-qr-code/?size=200x200&ecc=L&margin=1&data='
                      + encodeURIComponent(verifyUrl);
      var qrBlob    = UrlFetchApp.fetch(qrApiUrl).getBlob().setName('qr.png').setContentType('image/png');

      var productos = (order.products || []).map(function(p) {
        var n = p.name; n = (typeof n === 'object') ? (n.es || Object.values(n)[0] || '') : (n || '');
        return p.quantity + 'x ' + n;
      }).join('\n');

      enviarEmail(email, nombre, order, qrBlob, productos);
      Logger.log('✅ QR reenviado — orden ' + orderId + ' → ' + email);
      enviados++;
      Utilities.sleep(1000); // respetar límite de envío de mails
    } catch(e) {
      Logger.log('❌ Error en orden ' + orderId + ': ' + e.message);
      errores++;
    }
  }
  Logger.log('=== reenviarQRsPendientes: ' + enviados + ' enviados, ' + errores + ' errores, ' + omitidos + ' omitidos (históricos >'+DIAS_MAX+'d) ===');
}

// ── PREVIEW INFORME MENSUAL (browser, sin enviar mails) ─────────────────────
// Acceder con: ?action=preview_informe   (mes actual - 1)
//              ?action=preview_informe&mes=2026-09  (mes específico)
function previewInformeMensual(mesParam) {
  var ss    = SpreadsheetApp.openById(CONFIG.VENTAS_SHEET_ID);
  var sheet = ss.getSheetByName('Ventas');
  if (!sheet) return HtmlService.createHtmlOutput('<p>Sheet Ventas no encontrada.</p>');

  var data = sheet.getDataRange().getValues();

  var mesPasado;
  if (mesParam && mesParam.match(/^\d{4}-\d{2}$/)) {
    var parts = mesParam.split('-');
    mesPasado = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, 1);
  } else {
    var hoy = new Date();
    mesPasado = new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1);
  }
  var mesNum    = mesPasado.getMonth();
  var anioNum   = mesPasado.getFullYear();
  var mesNombre = mesPasado.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
  var mesLabel  = mesNombre.charAt(0).toUpperCase() + mesNombre.slice(1);

  var porGrado = {}, totalAporte = 0, totalUnidades = 0;

  for (var i = 1; i < data.length; i++) {
    var row   = data[i];
    var fecha = new Date(row[0]);
    if (isNaN(fecha.getTime())) continue;
    if (fecha.getMonth() !== mesNum || fecha.getFullYear() !== anioNum) continue;
    var qty         = parseInt(row[7])    || 0;
    var aporteGrado = parseFloat(row[20]) || 0;
    var grado       = normalizarGradoGAS(String(row[21] || ''));
    totalUnidades  += qty;
    totalAporte    += aporteGrado;
    if (grado && grado !== '(Sin observaciones)') {
      if (!porGrado[grado]) porGrado[grado] = { aporte: 0, unidades: 0 };
      porGrado[grado].aporte   += aporteGrado;
      porGrado[grado].unidades += qty;
    }
  }

  var grados = Object.keys(porGrado).sort(function(a, b) {
    if (a === 'J') return -1;
    if (b === 'J') return 1;
    return parseInt(a) - parseInt(b);
  });

  if (grados.length === 0) {
    return HtmlService.createHtmlOutput(
      '<p style="font-family:sans-serif;padding:32px;color:#888">Sin aportes por grado en ' + mesLabel + '.</p>'
    );
  }

  var filasGrado = grados.map(function(g) {
    var d = porGrado[g];
    return '<tr>' +
      '<td style="padding:10px 14px;border-bottom:1px solid #e8f5e9;color:#374151">' + formatearGrado(g) + '</td>' +
      '<td style="padding:10px 14px;border-bottom:1px solid #e8f5e9;text-align:right;font-weight:700;color:#1a5c2a">$' + Math.round(d.aporte).toLocaleString('es-AR') + '</td>' +
      '<td style="padding:10px 14px;border-bottom:1px solid #e8f5e9;text-align:right;color:#6b7280">' + d.unidades + '</td>' +
      '</tr>';
  }).join('');

  var html =
    '<div style="font-family:-apple-system,\'Segoe UI\',sans-serif;max-width:560px;margin:auto;padding:24px;color:#1a1a2e">' +
    '<p style="font-size:11px;color:#c00;background:#fff3cd;padding:8px 12px;border-radius:6px;margin-bottom:20px">⚠️ PREVIEW — este mail aún no fue enviado</p>' +
    '<div style="text-align:center;padding:0 0 24px 0">' +
    '<img src="' + LOGO_B64 + '" style="max-width:200px;width:55%" alt="Diente de León">' +
    '</div>' +
    '<h2 style="color:#3a7d44;margin:0 0 8px 0;font-size:20px">Resumen de aportes · ' + mesLabel + '</h2>' +
    '<p style="color:#555;margin:0 0 20px 0;font-size:14px;line-height:1.6">Gracias a las compras de toda la comunidad Dandelion, este mes se generaron aportes para cada grado. Acá compartimos el resumen:</p>' +
    '<table style="width:100%;border-collapse:collapse;margin-bottom:20px;border-radius:10px;overflow:hidden;border:1px solid #c8e6c9">' +
    '<thead><tr style="background:#3a7d44">' +
    '<th style="padding:11px 14px;text-align:left;color:#fff;font-size:13px;font-weight:600">Grado</th>' +
    '<th style="padding:11px 14px;text-align:right;color:#fff;font-size:13px;font-weight:600">Aporte recaudado</th>' +
    '<th style="padding:11px 14px;text-align:right;color:#fff;font-size:13px;font-weight:600">Unidades vendidas</th>' +
    '</tr></thead>' +
    '<tbody>' + filasGrado + '</tbody>' +
    '<tfoot><tr style="background:#e8f5e9">' +
    '<td style="padding:11px 14px;font-weight:700;font-size:14px">Total</td>' +
    '<td style="padding:11px 14px;text-align:right;font-weight:700;font-size:14px;color:#1a5c2a">$' + Math.round(totalAporte).toLocaleString('es-AR') + '</td>' +
    '<td style="padding:11px 14px;text-align:right;font-weight:700;font-size:14px;color:#555">' + totalUnidades + '</td>' +
    '</tr></tfoot>' +
    '</table>' +
    '<p style="font-size:13px;color:#555;line-height:1.6">Los aportes se transfieren a cada grado durante los primeros días del mes. Si tenés alguna consulta o querés verificar el destino de tu aporte, <a href="https://escuela-dandelion.github.io/Comision-Recursos/wiki-aportes-grado.html" style="color:#3a7d44">visitá nuestra wiki</a>.</p>' +
    '<p style="font-size:11px;color:#aaa;margin-top:24px;padding-top:14px;border-top:1px solid #eee;text-align:center">Tienda Diente de León · Escuela Dandelion Pedagogía Waldorf · Córdoba</p>' +
    '</div>';

  return HtmlService.createHtmlOutput(html).setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

// Test: envía el mail de QR + bloque de aportes a robertson.ine@gmail.com usando el pedido 630
// Corré desde el editor para verificar el formato antes de deployar cambios
// ── TEST: verificar regla de aporte para una marca o SKU ─────────────────────
// Correr desde el editor para ver en los logs qué regla aplica y cuánto
// sería el aporte para un precio de ejemplo.
function testConfigAporteMarca() {
  var MARCA_O_SKU = 'MARCA:MIX Y FRUTOS SECOS'; // cambiá esto para probar otra marca o SKU
  var PRECIO_EJEMPLO = 1000;                      // precio de venta de ejemplo
  var FECHA_ORDEN = new Date();                   // fecha a la que se busca la regla vigente

  var config = leerConfigProductos();
  Logger.log('Reglas cargadas: ' + config.length);

  var regla = buscarRegla(config, MARCA_O_SKU, FECHA_ORDEN);

  if (!regla) {
    Logger.log('⚠️ No se encontró ninguna regla para "' + MARCA_O_SKU + '" a la fecha ' + FECHA_ORDEN.toLocaleDateString('es-AR'));
    Logger.log('Claves disponibles en ConfigProductos:');
    config.forEach(function(r) { Logger.log('  · ' + r.clave + ' (vigente desde ' + r.vigente.toLocaleDateString('es-AR') + ')'); });
    return;
  }

  Logger.log('✅ Regla encontrada:');
  Logger.log('  clave:      ' + regla.clave);
  Logger.log('  pctGrado:   ' + (regla.pctGrado * 100) + '%');
  Logger.log('  pctEscuela: ' + (regla.pctEscuela !== null ? (regla.pctEscuela * 100) + '%' : 'calculado por margen'));
  Logger.log('  vigente:    ' + regla.vigente.toLocaleDateString('es-AR'));
  Logger.log('');
  Logger.log('Simulación para precio $' + PRECIO_EJEMPLO + ':');

  if (regla.pctEscuela === 1) {
    Logger.log('  → 100% a escuela: $' + PRECIO_EJEMPLO + ' (no aplica aporte a grado)');
  } else {
    var aGrado   = Math.round(PRECIO_EJEMPLO * regla.pctGrado);
    var aEscuela = regla.pctEscuela !== null
      ? Math.round(PRECIO_EJEMPLO * regla.pctEscuela)
      : '(depende del costo)';
    Logger.log('  → Aporte a grado:   $' + aGrado + ' (' + (regla.pctGrado * 100) + '%)');
    Logger.log('  → Aporte a escuela: $' + aEscuela);
  }
}

function testEnviarEmailAporte() {
  var ORDER_ID = '2070879050';
  var resp  = UrlFetchApp.fetch(
    'https://api.tiendanube.com/v1/' + CONFIG.STORE_ID + '/orders/' + ORDER_ID,
    { headers: { 'Authentication': 'bearer ' + CONFIG.API_TOKEN, 'User-Agent': CONFIG.TIENDA_NOMBRE + ' (retiro-automatico)' }, muteHttpExceptions: true }
  );
  var order = JSON.parse(resp.getContentText());

  var orderId   = String(order.id);
  var nombre    = (order.contact_name || 'Familia').split(' ')[0];
  var productos = (order.products || []).map(function(p) {
    var n = p.name; n = (typeof n === 'object') ? (n.es || n.pt || Object.values(n)[0] || '') : (n || '');
    return p.quantity + 'x ' + n;
  }).join('\n');

  var token     = generarToken(orderId);
  var verifyUrl = 'https://escuela-dandelion.github.io/Comision-Recursos/admin.html?view=qr&id='
                  + encodeURIComponent(orderId) + '&token=' + encodeURIComponent(token);
  var qrApiUrl  = 'https://api.qrserver.com/v1/create-qr-code/?size=200x200&ecc=L&margin=1&data='
                  + encodeURIComponent(verifyUrl);
  var qrBlob    = UrlFetchApp.fetch(qrApiUrl).getBlob().setName('qr.png').setContentType('image/png');

  enviarEmail('robertson.ine@gmail.com', nombre, order, qrBlob, productos);
  Logger.log('[TEST] Mail enviado a robertson.ine@gmail.com — pedido #' + order.number);
}

// ── VENTAS DIGITALES ────────────────────────────────────────────────────────

function apiDigitales(email) {
  if (!email) return { ok: false, error: 'Email requerido.' };
  var user = AUTH_EMAILS[email.toLowerCase().trim()];
  if (!user) return { ok: false, error: 'Email no autorizado.' };
  if (user.role !== 'ADMIN' && user.role !== 'FGP_DIG') return { ok: false, error: 'Sin permiso para ver ventas digitales.' };

  try {
    var ss    = SpreadsheetApp.openById(CONFIG.VENTAS_SHEET_ID);
    var sheet = ss.getSheetByName('Digitales');
    if (!sheet) return { ok: true, rows: [] };
    var data = sheet.getDataRange().getValues();
    if (data.length <= 1) return { ok: true, rows: [] };
    var rows = [];
    for (var i = 1; i < data.length; i++) {
      var row   = data[i];
      var fecha = row[0] instanceof Date ? row[0] : null;
      rows.push({
        fecha:         fecha ? Utilities.formatDate(fecha, 'America/Argentina/Cordoba', 'dd/MM/yyyy HH:mm') : '',
        pedido:        String(row[1] || ''),
        id:            String(row[2] || ''),
        nombre:        String(row[3] || ''),
        email:         String(row[4] || ''),
        producto:      String(row[5] || ''),
        sku:           String(row[6] || ''),
        cantidad:      parseInt(row[7]) || 0,
        precio_unit:   parseFloat(row[8]) || 0,
        total_linea:   parseFloat(row[9]) || 0,
        total_pedido:  parseFloat(row[10]) || 0,
        metodo_pago:   String(row[11] || '')
      });
    }
    return { ok: true, rows: rows };
  } catch(e) {
    Logger.log('Error apiDigitales: ' + e);
    return { ok: false, error: 'Error al cargar datos.' };
  }
}

// ── INFORME MENSUAL ─────────────────────────────────────────────────────────

// Ejecutar una vez para activar el trigger automático el 1ro de cada mes
function configurarTriggerMensual() {
  ScriptApp.getProjectTriggers().forEach(function(t) {
    if (t.getHandlerFunction() === 'enviarInformeMensual') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('enviarInformeMensual')
    .timeBased()
    .onMonthDay(1)
    .atHour(9)
    .create();
  Logger.log('Trigger configurado: enviarInformeMensual el 1ro de cada mes a las 9hs.');
}

function enviarInformeMensual() {
  var ss    = SpreadsheetApp.openById(CONFIG.VENTAS_SHEET_ID);
  var sheet = ss.getSheetByName('Ventas');
  if (!sheet) { Logger.log('Sheet Ventas no encontrada.'); return; }

  var data = sheet.getDataRange().getValues();

  var hoy       = new Date();
  var mesPasado = new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1);
  var mesNum    = mesPasado.getMonth();
  var anioNum   = mesPasado.getFullYear();
  var mesNombre = mesPasado.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
  var mesLabel  = mesNombre.charAt(0).toUpperCase() + mesNombre.slice(1);

  var porGrado      = {};
  var emailsSet     = {};
  var totalAporte   = 0;
  var totalUnidades = 0;

  for (var i = 1; i < data.length; i++) {
    var row   = data[i];
    var fecha = new Date(row[0]);
    if (isNaN(fecha.getTime())) continue;
    if (fecha.getMonth() !== mesNum || fecha.getFullYear() !== anioNum) continue;

    var email       = String(row[4]  || '').trim();
    var qty         = parseInt(row[7])      || 0;
    var aporteGrado = parseFloat(row[20])   || 0;
    var grado       = normalizarGradoGAS(String(row[21] || ''));

    if (email && email.indexOf('@') > -1) emailsSet[email] = true;

    totalUnidades += qty;
    totalAporte   += aporteGrado;

    if (grado && grado !== '(Sin observaciones)') {
      if (!porGrado[grado]) porGrado[grado] = { aporte: 0, unidades: 0 };
      porGrado[grado].aporte   += aporteGrado;
      porGrado[grado].unidades += qty;
    }
  }

  var grados = Object.keys(porGrado).sort(function(a, b) {
    if (a === 'J') return -1;
    if (b === 'J') return 1;
    return parseInt(a) - parseInt(b);
  });

  if (grados.length === 0) {
    Logger.log('Sin aportes por grado en ' + mesLabel + '. No se envía mail.');
    return;
  }

  var filasGrado = grados.map(function(g) {
    var d = porGrado[g];
    return '<tr>' +
      '<td style="padding:10px 14px;border-bottom:1px solid #e8f5e9;color:#374151">' + formatearGrado(g) + '</td>' +
      '<td style="padding:10px 14px;border-bottom:1px solid #e8f5e9;text-align:right;font-weight:700;color:#1a5c2a">$' + Math.round(d.aporte).toLocaleString('es-AR') + '</td>' +
      '<td style="padding:10px 14px;border-bottom:1px solid #e8f5e9;text-align:right;color:#6b7280">' + d.unidades + '</td>' +
      '</tr>';
  }).join('');

  var html =
    '<div style="font-family:-apple-system,\'Segoe UI\',sans-serif;max-width:560px;margin:auto;padding:24px;color:#1a1a2e">' +
    '<div style="text-align:center;padding:0 0 24px 0">' +
    '<img src="' + LOGO_B64 + '" style="max-width:200px;width:55%" alt="Diente de León">' +
    '</div>' +
    '<h2 style="color:#3a7d44;margin:0 0 8px 0;font-size:20px">Resumen de aportes · ' + mesLabel + '</h2>' +
    '<p style="color:#555;margin:0 0 20px 0;font-size:14px;line-height:1.6">Gracias a las compras de toda la comunidad Dandelion, este mes se generaron aportes para cada grado. Acá compartimos el resumen:</p>' +

    '<table style="width:100%;border-collapse:collapse;margin-bottom:20px;border-radius:10px;overflow:hidden;border:1px solid #c8e6c9">' +
    '<thead><tr style="background:#3a7d44">' +
    '<th style="padding:11px 14px;text-align:left;color:#fff;font-size:13px;font-weight:600">Grado</th>' +
    '<th style="padding:11px 14px;text-align:right;color:#fff;font-size:13px;font-weight:600">Aporte recaudado</th>' +
    '<th style="padding:11px 14px;text-align:right;color:#fff;font-size:13px;font-weight:600">Unidades vendidas</th>' +
    '</tr></thead>' +
    '<tbody>' + filasGrado + '</tbody>' +
    '<tfoot><tr style="background:#e8f5e9">' +
    '<td style="padding:11px 14px;font-weight:700;font-size:14px">Total</td>' +
    '<td style="padding:11px 14px;text-align:right;font-weight:700;font-size:14px;color:#1a5c2a">$' + Math.round(totalAporte).toLocaleString('es-AR') + '</td>' +
    '<td style="padding:11px 14px;text-align:right;font-weight:700;font-size:14px;color:#555">' + totalUnidades + '</td>' +
    '</tr></tfoot>' +
    '</table>' +

    '<p style="font-size:13px;color:#555;line-height:1.6">Los aportes se transfieren a cada grado durante los primeros días del mes. Si tenés alguna consulta o querés verificar el destino de tu aporte, <a href="https://escuela-dandelion.github.io/Comision-Recursos/wiki-aportes-grado.html" style="color:#3a7d44">visitá nuestra wiki</a>.</p>' +
    '<p style="font-size:11px;color:#aaa;margin-top:24px;padding-top:14px;border-top:1px solid #eee;text-align:center">Tienda Diente de León · Escuela Dandelion Pedagogía Waldorf · Córdoba</p>' +
    '</div>';

  var asunto  = 'Tienda Diente de León — Aportes de ' + mesLabel;
  var emails  = Object.keys(emailsSet);
  var enviados = 0;

  emails.forEach(function(email) {
    try {
      GmailApp.sendEmail(email, asunto, '', {
        htmlBody:    html,
        from:        'tiendavirtual.dientedeleon@gmail.com',
        name:        'Tienda Diente de León'
      });
      enviados++;
    } catch(e) {
      Logger.log('Error enviando a ' + email + ': ' + e.message);
    }
  });

  Logger.log('Informe ' + mesLabel + ' enviado a ' + enviados + '/' + emails.length + ' destinatarios. Aporte total: $' + Math.round(totalAporte) + ' | Unidades: ' + totalUnidades);
}

// Test: envía el informe mensual solo a robertson.ine@gmail.com para verificar el formato
// Corré desde el editor antes de deployar cambios en el diseño del informe
function testEnviarInformeMensual() {
  var ss    = SpreadsheetApp.openById(CONFIG.VENTAS_SHEET_ID);
  var sheet = ss.getSheetByName('Ventas');
  if (!sheet) { Logger.log('Sheet Ventas no encontrada.'); return; }

  var data = sheet.getDataRange().getValues();

  var hoy = new Date();
  var mesPasado = new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1);
  var mesNum    = mesPasado.getMonth();
  var anioNum   = mesPasado.getFullYear();
  var mesNombre = mesPasado.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
  var mesLabel  = mesNombre.charAt(0).toUpperCase() + mesNombre.slice(1);

  var porGrado = {}, totalAporte = 0, totalUnidades = 0;

  for (var i = 1; i < data.length; i++) {
    var row   = data[i];
    var fecha = new Date(row[0]);
    if (isNaN(fecha.getTime())) continue;
    if (fecha.getMonth() !== mesNum || fecha.getFullYear() !== anioNum) continue;
    var qty         = parseInt(row[7])    || 0;
    var aporteGrado = parseFloat(row[20]) || 0;
    var grado       = normalizarGradoGAS(String(row[21] || ''));
    totalUnidades += qty;
    totalAporte   += aporteGrado;
    if (grado && grado !== '(Sin observaciones)') {
      if (!porGrado[grado]) porGrado[grado] = { aporte: 0, unidades: 0 };
      porGrado[grado].aporte   += aporteGrado;
      porGrado[grado].unidades += qty;
    }
  }

  var grados = Object.keys(porGrado).sort(function(a, b) {
    if (a === 'J') return -1; if (b === 'J') return 1;
    return parseInt(a) - parseInt(b);
  });
  if (grados.length === 0) { Logger.log('[TEST] Sin aportes para ' + mesLabel); return; }

  var filasGrado = grados.map(function(g) {
    var d = porGrado[g];
    return '<tr>' +
      '<td style="padding:10px 14px;border-bottom:1px solid #e8f5e9;color:#374151">' + formatearGrado(g) + '</td>' +
      '<td style="padding:10px 14px;border-bottom:1px solid #e8f5e9;text-align:right;font-weight:700;color:#1a5c2a">$' + Math.round(d.aporte).toLocaleString('es-AR') + '</td>' +
      '<td style="padding:10px 14px;border-bottom:1px solid #e8f5e9;text-align:right;color:#6b7280">' + d.unidades + '</td>' +
      '</tr>';
  }).join('');

  var html =
    '<div style="font-family:-apple-system,\'Segoe UI\',sans-serif;max-width:560px;margin:auto;padding:24px;color:#1a1a2e">' +
    '<p style="font-size:11px;color:#c00;background:#fff3cd;padding:8px 12px;border-radius:6px;margin-bottom:20px">⚠️ TEST — no fue enviado a las familias</p>' +
    '<div style="text-align:center;padding:0 0 24px 0"><img src="' + LOGO_B64 + '" style="max-width:200px;width:55%" alt="Diente de León"></div>' +
    '<h2 style="color:#3a7d44;margin:0 0 8px 0;font-size:20px">Resumen de aportes · ' + mesLabel + '</h2>' +
    '<p style="color:#555;margin:0 0 20px 0;font-size:14px;line-height:1.6">Gracias a las compras de toda la comunidad Dandelion, este mes se generaron aportes para cada grado. Acá compartimos el resumen:</p>' +
    '<table style="width:100%;border-collapse:collapse;margin-bottom:20px;border-radius:10px;overflow:hidden;border:1px solid #c8e6c9">' +
    '<thead><tr style="background:#3a7d44">' +
    '<th style="padding:11px 14px;text-align:left;color:#fff;font-size:13px;font-weight:600">Grado</th>' +
    '<th style="padding:11px 14px;text-align:right;color:#fff;font-size:13px;font-weight:600">Aporte recaudado</th>' +
    '<th style="padding:11px 14px;text-align:right;color:#fff;font-size:13px;font-weight:600">Unidades vendidas</th>' +
    '</tr></thead><tbody>' + filasGrado + '</tbody>' +
    '<tfoot><tr style="background:#e8f5e9">' +
    '<td style="padding:11px 14px;font-weight:700;font-size:14px">Total</td>' +
    '<td style="padding:11px 14px;text-align:right;font-weight:700;font-size:14px;color:#1a5c2a">$' + Math.round(totalAporte).toLocaleString('es-AR') + '</td>' +
    '<td style="padding:11px 14px;text-align:right;font-weight:700;font-size:14px;color:#555">' + totalUnidades + '</td>' +
    '</tr></tfoot></table>' +
    '<p style="font-size:13px;color:#555;line-height:1.6">Los aportes se transfieren a cada grado durante los primeros días del mes.</p>' +
    '<p style="font-size:11px;color:#aaa;margin-top:24px;padding-top:14px;border-top:1px solid #eee;text-align:center">Tienda Diente de León · Escuela Dandelion Pedagogía Waldorf · Córdoba</p>' +
    '</div>';

  GmailApp.sendEmail('robertson.ine@gmail.com', '[TEST] Tienda Diente de León — Aportes de ' + mesLabel, '', {
    htmlBody: html, from: 'tiendavirtual.dientedeleon@gmail.com', name: 'Tienda Diente de León'
  });
  Logger.log('[TEST] Mail enviado a robertson.ine@gmail.com — ' + mesLabel + ' | Aportes: $' + Math.round(totalAporte) + ' | Unidades: ' + totalUnidades);
}

// ══════════════════════════════════════════════════════════════
//  GESTIÓN DE PRODUCTOS — TiendaNube API
// ══════════════════════════════════════════════════════════════

function _tnHeaders() {
  return {
    'Authentication': 'bearer ' + CONFIG.API_TOKEN,
    'Content-Type':   'application/json',
    'User-Agent':     CONFIG.TIENDA_NOMBRE + ' (gestion-productos)'
  };
}

function apiTogglePublicado(email, productoId, publicado) {
  var user = _authGestion(email);
  if (!user) return { ok: false, error: 'No autorizado' };
  if (!productoId) return { ok: false, error: 'producto_id requerido' };
  try {
    var url  = 'https://api.tiendanube.com/v1/' + CONFIG.STORE_ID + '/products/' + productoId;
    var resp = UrlFetchApp.fetch(url, {
      method: 'put',
      headers: _tnHeaders(),
      payload: JSON.stringify({ published: publicado }),
      muteHttpExceptions: true
    });
    var code = resp.getResponseCode();
    if (code !== 200 && code !== 201) return { ok: false, error: 'TiendaNube error ' + code + ': ' + resp.getContentText().substring(0, 100) };
    _invalidarCacheProductos(email);
    return { ok: true, publicado: publicado };
  } catch(err) {
    return { ok: false, error: String(err) };
  }
}

function _puedeGestionarMarca(user, brand) {
  if (!user.marcas || user.marcas.length === 0) return user.role === 'ADMIN';
  var up = String(brand || '').toUpperCase();
  return user.marcas.some(function(m) { return m.toUpperCase() === up; });
}

function _authGestion(email) {
  if (!email) return null;
  var user = AUTH_EMAILS[email.toLowerCase().trim()];
  if (!user) return null;
  // Sintetizar marcas desde proveedores si es necesario (nuevo esquema)
  if (!user.marcas && user.proveedores) {
    user.marcas = _marcasDeProveedores(user);
  }
  var puedeGestionar = user.role === 'ADMIN' || user.role === 'FGP_DIG' || (user.marcas && user.marcas.length > 0);
  return puedeGestionar ? user : null;
}

function _retirosCacheKey(estadoFiltro, diasFiltro) {
  return 'RETIROS_V1_' + (estadoFiltro || 'todos') + '_' + (diasFiltro || 0);
}

function _invalidarCacheRetiros() {
  try {
    CacheService.getScriptCache().removeAll([
      'RETIROS_V1_Pendiente_0',
      'RETIROS_V1_Entregado_60',
      'RETIROS_V1_Todos_30',
      'RETIROS_V1_todos_0',
      'RETIROS_V1__0'
    ]);
  } catch(e) {}
}

function _productosCacheKey(email) {
  var v = PropertiesService.getScriptProperties().getProperty('PROD_CACHE_VERSION') || '0';
  return 'PROD_v' + v + '_' + email.toLowerCase().replace(/[^a-z0-9]/g, '_');
}

function _invalidarCacheProductos(email) {
  try { CacheService.getScriptCache().remove(_productosCacheKey(email)); } catch(e) {}
}

function apiProductos(email) {
  var user = _authGestion(email);
  if (!user) return { ok: false, error: 'Sin permiso para gestionar productos.' };

  try {
    var url  = 'https://api.tiendanube.com/v1/' + CONFIG.STORE_ID + '/products?per_page=200';
    var resp = UrlFetchApp.fetch(url, { headers: _tnHeaders(), muteHttpExceptions: true });
    if (resp.getResponseCode() !== 200) return { ok: false, error: 'Error al cargar productos de TiendaNube.' };
    var productos = JSON.parse(resp.getContentText());

    if (user.role === 'FGP_DIG') {
      productos = productos.filter(function(p) {
        return CONFIG.DIGITAL_PRODUCT_IDS.indexOf(String(p.id)) !== -1;
      });
    } else if (user.role !== 'ADMIN' && user.marcas && user.marcas.length > 0) {
      var marcasUp = user.marcas.map(function(m) { return m.toUpperCase(); });
      productos = productos.filter(function(p) {
        return marcasUp.indexOf(String(p.brand || '').toUpperCase()) !== -1;
      });
    }

    var velResult  = getVelocidades();
    var velocidades = velResult.velocidades;
    var diasActivos = velResult.diasActivos;
    var overrides   = leerOverridesStock();
    var configMarcas = leerConfigAlertas();
    var ORDEN_SEM = { rojo: 0, naranja: 1, verde: 2 };

    var rows = productos.map(function(p) {
      var nombre = typeof p.name        === 'object' ? (p.name.es        || p.name.pt        || Object.values(p.name)[0]        || '') : (p.name        || '');
      var desc   = typeof p.description === 'object' ? (p.description.es || p.description.pt || '') : (p.description || '');
      var marcaUp = String(p.brand || '').toUpperCase();
      var cfg     = configMarcas[marcaUp] || { leadTime: 10, stockMinimo: CONFIG_STOCK.STOCK_MINIMO };

      var variantes = (p.variants || []).map(function(v) {
        var vn = typeof v.name === 'object' ? (Object.values(v.name).filter(Boolean)[0] || '') : (v.name || '');
        var ov = overrides[p.id + '_' + v.id] || {};
        var sku     = v.sku || '';
        var velMes  = buscarVelocidad(sku, velocidades) || 0;
        var umbral  = (ov.umbralOverride !== null && ov.umbralOverride !== undefined)
                        ? ov.umbralOverride
                        : calcularUmbral(sku, cfg.leadTime, velocidades, diasActivos);
        var piso    = (ov.pisoOverride   !== null && ov.pisoOverride   !== undefined)
                        ? ov.pisoOverride
                        : cfg.stockMinimo;
        var precio      = parseFloat(v.price             || 0);
        var precioPromo = parseFloat(v.promotional_price || 0);
        var costo       = parseFloat(v.cost              || 0);
        var margen  = precio > 0 ? Math.round(((precio - costo) / precio) * 100) : null;
        var semaforo = 'verde';
        if (v.stock !== null && v.stock !== undefined) {
          var st = parseInt(v.stock);
          if (st < piso)     semaforo = 'rojo';
          else if (st <= umbral) semaforo = 'naranja';
        }
        return {
          id:             String(v.id),
          sku:            v.sku || '',
          nombre:         vn,
          precio:         precio,
          precio_promo:   precioPromo,
          costo:          costo,
          margen:         margen,
          stock:          (v.stock === null || v.stock === undefined) ? null : parseInt(v.stock),
          stockP:         (ov.stockP !== null && ov.stockP !== undefined) ? ov.stockP : null,
          stockS:         (ov.stockS !== null && ov.stockS !== undefined) ? ov.stockS : null,
          umbral:         umbral,
          umbralOverride: (ov.umbralOverride !== null && ov.umbralOverride !== undefined) ? ov.umbralOverride : null,
          piso:           piso,
          pisoOverride:   (ov.pisoOverride   !== null && ov.pisoOverride   !== undefined) ? ov.pisoOverride   : null,
          leadTime:       cfg.leadTime || 10,
          velMes:         velMes,
          semaforo:       semaforo,
          activo:         v.visible !== false,
          image_id:       v.image_id ? String(v.image_id) : null,
          alarmaActivada: ov.alarmaActivada !== false,
          weight:         parseFloat(v.weight || 0),
          width:          parseFloat(v.width  || 0),
          height:         parseFloat(v.height || 0),
          depth:          parseFloat(v.depth  || 0),
          _dbg_clave_vel: sku
        };
      });

      // semáforo del producto = el peor de sus variantes activas
      var semProd = 'verde';
      variantes.forEach(function(v) {
        if (v.activo && ORDEN_SEM[v.semaforo] < ORDEN_SEM[semProd]) semProd = v.semaforo;
      });

      return {
        id:        String(p.id),
        nombre:    nombre,
        descripcion: desc,
        imagen:    p.images && p.images.length > 0 ? p.images[0].src : '',
        imagenes:  (p.images || []).map(function(img) { return { id: String(img.id), src: img.src }; }),
        brand:     String(p.brand || ''),
        proveedor: marcaToProveedor(String(p.brand || '').toUpperCase()) || String(p.brand || ''),
        publicado: p.published !== false,
        esDigital: CONFIG.DIGITAL_PRODUCT_IDS.indexOf(String(p.id)) !== -1,
        semaforo:  semProd,
        variantes: variantes
      };
    });

    // Pedidos activos por marca — normalización elimina artículos y tildes para comparación robusta
    function normMarca(s) {
      return String(s || '').toUpperCase()
        .normalize('NFD').replace(/[̀-ͯ]/g, '')
        .replace(/\b(DE|LA|EL|LOS|LAS|DEL|Y|E)\b/g, '')
        .replace(/\s+/g, ' ').trim();
    }
    var pedidosActivos = {};
    try {
      var ACTIVOS_EST = ['solicitado', 'confirmado', 'en camino', 'entregado en escuela', 'recibido', 'en proceso'];
      var ss2 = SpreadsheetApp.openById(CONFIG.PEDIDOS_SHEET_ID);
      var pedSheet = null;
      var allSheets = ss2.getSheets();
      for (var si = 0; si < allSheets.length; si++) {
        if (String(allSheets[si].getSheetId()) === '857535467') { pedSheet = allSheets[si]; break; }
      }
      if (!pedSheet) pedSheet = ss2.getSheets()[0];
      var pedData = pedSheet.getDataRange().getValues();
      for (var pi = 1; pi < pedData.length; pi++) {
        var norden       = String(pedData[pi][0] || '').trim();
        var proveedorRaw = String(pedData[pi][2] || '').trim();
        var estadoPed    = String(pedData[pi][5] || '').trim();
        if (!norden || !proveedorRaw || ACTIVOS_EST.indexOf(estadoPed.toLowerCase()) === -1) continue;
        var marcaPed = normMarca(proveedorRaw);
        if (!pedidosActivos[marcaPed]) pedidosActivos[marcaPed] = [];
        pedidosActivos[marcaPed].push({ norden: norden, estado: estadoPed });
      }
    } catch(errPed) { Logger.log('apiProductos pedidos activos error: ' + errPed); }

    rows.forEach(function(r) {
      var brandKey = normMarca(r.brand);
      r.pedidos = pedidosActivos[brandKey] || [];
    });

    // Ordenar: rojo → naranja → verde
    rows.sort(function(a, b) { return ORDEN_SEM[a.semaforo] - ORDEN_SEM[b.semaforo]; });
    return { ok: true, productos: rows };
  } catch(err) {
    Logger.log('Error apiProductos: ' + err);
    return { ok: false, error: 'Error al cargar productos: ' + err.toString() };
  }
}

function apiUpdateProducto(email, productoId, nombre, descripcion) {
  var user = _authGestion(email);
  if (!user) return { ok: false, error: 'Sin permiso.' };
  if (user.role !== 'ADMIN') {
    var marca = fetchMarcaDeProducto(productoId);
    if (!_puedeGestionarMarca(user, marca)) return { ok: false, error: 'Sin permiso para editar este producto.' };
  }
  var body = {};
  if (nombre      !== undefined && nombre      !== null) body.name        = { es: nombre };
  if (descripcion !== undefined && descripcion !== null) body.description = { es: descripcion };
  if (!Object.keys(body).length) return { ok: false, error: 'Sin datos para actualizar.' };
  var url  = 'https://api.tiendanube.com/v1/' + CONFIG.STORE_ID + '/products/' + productoId;
  var resp = UrlFetchApp.fetch(url, { method: 'put', headers: _tnHeaders(), payload: JSON.stringify(body), muteHttpExceptions: true });
  if (resp.getResponseCode() !== 200) { Logger.log('apiUpdateProducto error: ' + resp.getContentText()); return { ok: false, error: 'Error al actualizar producto.' }; }
  _invalidarCacheProductos(email);
  return { ok: true };
}

function apiUpdateVariante(email, productoId, varianteId, precio, precioPromo, costo, stock, weight, width, height, depth, visible) {
  var user = _authGestion(email);
  if (!user) return { ok: false, error: 'Sin permiso.' };
  if (user.role !== 'ADMIN') {
    var marca = fetchMarcaDeProducto(productoId);
    if (!_puedeGestionarMarca(user, marca)) return { ok: false, error: 'Sin permiso para editar este producto.' };
  }
  if (user.role === 'FGP_EXT' && costo !== undefined && costo !== null && costo !== '')
    return { ok: false, error: 'FGP Externos no pueden modificar el costo.' };
  var body = {};
  if (precio      !== undefined && precio      !== null && precio      !== '') body.price             = parseFloat(precio);
  if (precioPromo !== undefined && precioPromo !== null && precioPromo !== '') body.promotional_price = parseFloat(precioPromo) > 0 ? parseFloat(precioPromo) : null;
  if (costo       !== undefined && costo       !== null && costo       !== '') body.cost              = parseFloat(costo);
  if (stock !== undefined && stock !== null) {
    var esInfinito = (stock === '' || stock === 'null' || stock === null);
    if (esInfinito) {
      body.stock_management = false;
    } else {
      body.stock_management = true;
      body.stock = parseInt(stock);
    }
  }
  var hayEnvio = (weight !== undefined && weight !== null && weight !== '') ||
                 (width  !== undefined && width  !== null && width  !== '') ||
                 (height !== undefined && height !== null && height !== '') ||
                 (depth  !== undefined && depth  !== null && depth  !== '');
  if (weight !== undefined && weight !== null && weight !== '') body.weight = parseFloat(weight);
  if (width  !== undefined && width  !== null && width  !== '') body.width  = parseFloat(width);
  if (height !== undefined && height !== null && height !== '') body.height = parseFloat(height);
  if (depth   !== undefined && depth   !== null && depth   !== '') body.depth   = parseFloat(depth);
  if (visible !== undefined && visible !== null && visible !== '' && visible !== 'undefined') body.visible = (visible === 'true' || visible === true);
  if (!Object.keys(body).length) return { ok: false, error: 'Sin datos para actualizar.' };

  // Fetch valores actuales antes del PUT para poder auditar el antes/después
  var varAntes = null;
  if (hayEnvio) {
    var url  = 'https://api.tiendanube.com/v1/' + CONFIG.STORE_ID + '/products/' + productoId + '/variants/' + varianteId;
    var fetchAntes = UrlFetchApp.fetch(url, { headers: _tnHeaders(), muteHttpExceptions: true });
    if (fetchAntes.getResponseCode() === 200) varAntes = JSON.parse(fetchAntes.getContentText());
  }

  var url  = 'https://api.tiendanube.com/v1/' + CONFIG.STORE_ID + '/products/' + productoId + '/variants/' + varianteId;
  var resp = UrlFetchApp.fetch(url, { method: 'put', headers: _tnHeaders(), payload: JSON.stringify(body), muteHttpExceptions: true });
  if (resp.getResponseCode() !== 200) { Logger.log('apiUpdateVariante error: ' + resp.getContentText()); return { ok: false, error: 'Error al actualizar variante.' }; }

  // Auditar cambios de envío
  if (hayEnvio && varAntes) {
    var auditId = varAntes.sku || (productoId + '_' + varianteId);
    var envioFields = { weight: weight, width: width, height: height, depth: depth };
    Object.keys(envioFields).forEach(function(campo) {
      var nuevo = envioFields[campo];
      if (nuevo === undefined || nuevo === null || nuevo === '') return;
      var ant = parseFloat(varAntes[campo] || 0);
      var nv  = parseFloat(nuevo);
      if (ant !== nv) registrarAuditLog(email, 'Producto', auditId, campo, ant, nv);
    });
  }

  _invalidarCacheProductos(email);
  return { ok: true };
}

function apiUpdateStockUbicaciones(email, productoId, varianteId, nombreVariante, stockPStr, stockSStr, stockAnteriorStr) {
  var user = _authGestion(email);
  if (!user) return { ok: false, error: 'Sin permiso.' };
  if (user.role !== 'ADMIN') {
    var marca = fetchMarcaDeProducto(productoId);
    if (!_puedeGestionarMarca(user, marca)) return { ok: false, error: 'Sin permiso para editar este producto.' };
  }

  var stockP = (stockPStr !== undefined && stockPStr !== '' && stockPStr !== null) ? parseInt(stockPStr) : 0;
  var stockS = (stockSStr !== undefined && stockSStr !== '' && stockSStr !== null) ? parseInt(stockSStr) : 0;
  var nuevoTotal    = stockP + stockS;
  var totalAnterior = (stockAnteriorStr !== undefined && stockAnteriorStr !== '' && stockAnteriorStr !== null) ? parseInt(stockAnteriorStr) : null;
  var totalCambio   = totalAnterior === null || nuevoTotal !== totalAnterior;

  // Guardar P/S en ConfigStock (cols 5 y 6)
  try {
    var ss  = SpreadsheetApp.openById(CONFIG_STOCK.SHEET_ID);
    var sh  = ss.getSheetByName('ConfigStock');
    if (!sh) { sh = ss.insertSheet('ConfigStock'); sh.appendRow(['Clave','Nombre','Umbral Override','Piso Override','Stock Primario','Stock Secundario']); }
    var dat = sh.getDataRange().getValues();
    var clave = productoId + '_' + varianteId;
    var found = false;
    for (var k = 1; k < dat.length; k++) {
      if (String(dat[k][0]).trim() === clave) {
        sh.getRange(k + 1, 5).setValue(stockP);
        sh.getRange(k + 1, 6).setValue(stockS);
        found = true; break;
      }
    }
    if (!found) sh.appendRow([clave, nombreVariante, '', '', stockP, stockS]);
  } catch(err) {
    Logger.log('Error guardando stock ubicaciones: ' + err);
    return { ok: false, error: 'Error al guardar en sheet.' };
  }

  // Solo sincronizar TiendaNube si el total cambió
  if (totalCambio) {
    var url  = 'https://api.tiendanube.com/v1/' + CONFIG.STORE_ID + '/products/' + productoId + '/variants/' + varianteId;
    var resp = UrlFetchApp.fetch(url, { method: 'put', headers: _tnHeaders(), payload: JSON.stringify({ stock: nuevoTotal, stock_management: true }), muteHttpExceptions: true });
    var respCode = resp.getResponseCode();
    if (respCode !== 200) return { ok: false, error: 'Error TiendaNube al sincronizar stock (' + respCode + ').' };
    // Validar que TiendaNube efectivamente aplicó el nuevo stock
    try {
      var tnBody = JSON.parse(resp.getContentText());
      var tnStock = tnBody.stock !== null && tnBody.stock !== undefined ? parseInt(tnBody.stock) : null;
      Logger.log('[stock update] SKU=' + nombreVariante + ' nuevoTotal=' + nuevoTotal + ' tn_stock=' + tnStock);
      if (tnStock !== nuevoTotal) {
        // TN devolvió 200 pero el stock no coincide — puede ser cache de TN, reintento
        Utilities.sleep(1500);
        var resp2 = UrlFetchApp.fetch(url, { method: 'put', headers: _tnHeaders(), payload: JSON.stringify({ stock: nuevoTotal, stock_management: true }), muteHttpExceptions: true });
        if (resp2.getResponseCode() !== 200) return { ok: false, error: 'Error TiendaNube en reintento (' + resp2.getResponseCode() + ').' };
        var tnBody2 = JSON.parse(resp2.getContentText());
        var tnStock2 = tnBody2.stock !== null && tnBody2.stock !== undefined ? parseInt(tnBody2.stock) : null;
        Logger.log('[stock update reintento] SKU=' + nombreVariante + ' nuevoTotal=' + nuevoTotal + ' tn_stock=' + tnStock2);
        if (tnStock2 !== nuevoTotal) return { ok: false, error: 'TiendaNube no aplicó el stock ' + nuevoTotal + ' (devolvió ' + tnStock2 + '). Intentá de nuevo en unos segundos.' };
      }
    } catch(eParse) {
      Logger.log('[stock update] error parseando respuesta TN: ' + eParse);
    }
  }

  _invalidarCacheProductos(email);
  return { ok: true, totalCambio: totalCambio, nuevoTotal: nuevoTotal, stockP: stockP, stockS: stockS };
}

function apiDeleteImagen(email, productoId, imagenId) {
  var user = _authGestion(email);
  if (!user) return { ok: false, error: 'Sin permiso.' };
  if (user.role !== 'ADMIN') {
    var marca = fetchMarcaDeProducto(productoId);
    if (!_puedeGestionarMarca(user, marca)) return { ok: false, error: 'Sin permiso para editar este producto.' };
  }
  if (!imagenId) return { ok: false, error: 'imagen_id requerido.' };
  try {
    var url  = 'https://api.tiendanube.com/v1/' + CONFIG.STORE_ID + '/products/' + productoId + '/images/' + imagenId;
    var resp = UrlFetchApp.fetch(url, { method: 'delete', headers: _tnHeaders(), muteHttpExceptions: true });
    var code = resp.getResponseCode();
    if (code !== 200 && code !== 204) return { ok: false, error: 'Error al eliminar imagen: ' + code };
    _invalidarCacheProductos(email);
    return { ok: true };
  } catch(err) {
    Logger.log('Error apiDeleteImagen: ' + err);
    return { ok: false, error: 'Error al eliminar imagen.' };
  }
}

function apiUpdateImagen(email, productoId, base64Data, mimeType) {
  var user = _authGestion(email);
  if (!user) return { ok: false, error: 'Sin permiso.' };
  if (user.role !== 'ADMIN') {
    var marca = fetchMarcaDeProducto(productoId);
    if (!_puedeGestionarMarca(user, marca)) return { ok: false, error: 'Sin permiso para editar este producto.' };
  }
  if (!base64Data) return { ok: false, error: 'Imagen requerida.' };
  try {
    var prodUrl = 'https://api.tiendanube.com/v1/' + CONFIG.STORE_ID + '/products/' + productoId;
    var headers = { 'Authentication': 'bearer ' + CONFIG.API_TOKEN, 'User-Agent': CONFIG.TIENDA_NOMBRE + ' (gestion-productos)' };

    // Eliminar imágenes existentes
    var prodResp = UrlFetchApp.fetch(prodUrl, { headers: headers, muteHttpExceptions: true });
    if (prodResp.getResponseCode() === 200) {
      var prod = JSON.parse(prodResp.getContentText());
      (prod.images || []).forEach(function(img) {
        UrlFetchApp.fetch(prodUrl + '/images/' + img.id, { method: 'delete', headers: headers, muteHttpExceptions: true });
      });
    }

    // Subir nueva imagen como JSON con attachment base64
    var uploadResp = UrlFetchApp.fetch(prodUrl + '/images', {
      method: 'post',
      headers: Object.assign({}, headers, { 'Content-Type': 'application/json' }),
      payload: JSON.stringify({ attachment: base64Data, filename: 'producto.jpg' }),
      muteHttpExceptions: true
    });
    var code = uploadResp.getResponseCode();
    if (code !== 200 && code !== 201) { Logger.log('apiUpdateImagen error: ' + code + ' ' + uploadResp.getContentText()); return { ok: false, error: 'Error al subir imagen.' }; }
    return { ok: true };
  } catch(err) {
    Logger.log('Error apiUpdateImagen: ' + err);
    return { ok: false, error: 'Error al procesar imagen.' };
  }
}

function apiUpdateImagenVariante(email, productoId, varianteId, imagenIdAntiguo, base64Data, mimeType) {
  var user = _authGestion(email);
  if (!user) return { ok: false, error: 'Sin permiso.' };
  if (user.role !== 'ADMIN') {
    var marca = fetchMarcaDeProducto(productoId);
    if (!_puedeGestionarMarca(user, marca)) return { ok: false, error: 'Sin permiso para editar este producto.' };
  }
  if (!base64Data) return { ok: false, error: 'Imagen requerida.' };
  try {
    var prodUrl = 'https://api.tiendanube.com/v1/' + CONFIG.STORE_ID + '/products/' + productoId;
    var headers = _tnHeaders();
    if (imagenIdAntiguo) {
      UrlFetchApp.fetch(prodUrl + '/images/' + imagenIdAntiguo, { method: 'delete', headers: headers, muteHttpExceptions: true });
    }
    var uploadResp = UrlFetchApp.fetch(prodUrl + '/images', {
      method: 'post',
      headers: Object.assign({}, headers, { 'Content-Type': 'application/json' }),
      payload: JSON.stringify({ attachment: base64Data, filename: 'producto.jpg' }),
      muteHttpExceptions: true
    });
    var code = uploadResp.getResponseCode();
    if (code !== 200 && code !== 201) return { ok: false, error: 'Error al subir imagen: ' + code };
    var newImg = JSON.parse(uploadResp.getContentText());
    if (varianteId) {
      UrlFetchApp.fetch(prodUrl + '/variants/' + varianteId, {
        method: 'put', headers: headers,
        payload: JSON.stringify({ image_id: newImg.id }), muteHttpExceptions: true
      });
    }
    _invalidarCacheProductos(email);
    return { ok: true, imagen: { id: String(newImg.id), src: newImg.src } };
  } catch(err) {
    Logger.log('Error apiUpdateImagenVariante: ' + err);
    return { ok: false, error: 'Error al procesar imagen.' };
  }
}

// ──────────────────────────────────────────────────────────
// LIMPIEZA DE ENVIADOS
// ──────────────────────────────────────────────────────────

// Borra de la bandeja de enviados todos los emails QR enviados desde el alias de la tienda.
// Correr una vez manualmente o activar con activarLimpiezaEnviados().
function limpiarEnviadosQR() {
  var alias = 'tiendavirtual.dientedeleon@gmail.com';
  var asunto = 'Diente de Leon - Tu QR para retirar';
  var threads = GmailApp.search('in:sent from:' + alias + ' subject:"' + asunto + '"', 0, 500);
  threads.forEach(function(t) { t.moveToTrash(); });
  Logger.log('limpiarEnviadosQR: ' + threads.length + ' thread(s) eliminados.');
}

// Activa un trigger diario para limpiar enviados automáticamente.
function activarLimpiezaEnviados() {
  ScriptApp.getProjectTriggers().forEach(function(t) {
    if (t.getHandlerFunction() === 'limpiarEnviadosQR') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('limpiarEnviadosQR')
    .timeBased().everyDays(1).atHour(3).create();
  Logger.log('Trigger diario limpiarEnviadosQR activado (3am).');
}

// ═══════════════════════════════════════════════════════════
//  RESTAURAR col X — share de aportes (% del aporte del mes)
//  Correr restaurarShareAportesDryRun() primero, luego restaurarShareAportes().
// ═══════════════════════════════════════════════════════════

function restaurarShareAportesDryRun() {
  var cambios = _calcularShareAportes();
  if (!cambios.length) { Logger.log('Sin filas para actualizar.'); return; }
  Logger.log('=== DRY RUN — ' + cambios.length + ' filas ===');
  cambios.slice(0, 30).forEach(function(c) {
    Logger.log('Fila ' + c.fila + ' | mes:' + c.mes + ' aporte:' + c.aporte + ' total_mes:' + c.totalMes + ' → ' + c.share + '%');
  });
  if (cambios.length > 30) Logger.log('... y ' + (cambios.length - 30) + ' filas más');
  Logger.log('Ejecutá restaurarShareAportes() para aplicar.');
}

function restaurarShareAportes() {
  var cambios = _calcularShareAportes();
  if (!cambios.length) { Logger.log('Sin filas para actualizar.'); return; }
  var sheet = getVentasSheet();
  cambios.forEach(function(c) {
    sheet.getRange(c.fila, 24).setValue(c.share); // col X = columna 24 (1-indexed)
  });
  SpreadsheetApp.flush();
  Logger.log('restaurarShareAportes: ' + cambios.length + ' filas actualizadas en col X.');
  try { CacheService.getScriptCache().remove('DASHBOARD_V1'); } catch(e) {}
}

function _calcularShareAportes() {
  var sheet = getVentasSheet();
  var data  = sheet.getDataRange().getValues();
  // Paso 1: sumar aporteGrado por mes
  var totalPorMes = {};
  for (var i = 1; i < data.length; i++) {
    var fecha = data[i][0];
    if (!fecha) continue;
    var d = new Date(fecha);
    var mes = d.getFullYear() + '-' + ('0' + (d.getMonth()+1)).slice(-2);
    var aporte = parseFloat(data[i][20]) || 0; // col U (índice 20)
    totalPorMes[mes] = (totalPorMes[mes] || 0) + aporte;
  }
  // Paso 2: calcular share por fila
  var cambios = [];
  for (var j = 1; j < data.length; j++) {
    var fecha2 = data[j][0];
    if (!fecha2) continue;
    var d2 = new Date(fecha2);
    var mes2 = d2.getFullYear() + '-' + ('0' + (d2.getMonth()+1)).slice(-2);
    var aporte2 = parseFloat(data[j][20]) || 0;
    var total = totalPorMes[mes2] || 0;
    var share = (total > 0 && aporte2 > 0) ? parseFloat((aporte2 / total * 100).toFixed(2)) : 0;
    cambios.push({ fila: j + 1, mes: mes2, aporte: aporte2, totalMes: total, share: share });
  }
  return cambios;
}

// Completa col Y (Marca) en filas de Ventas donde esté vacía.
// Estrategia: 1) lookup SKU → brand desde TiendaNube, 2) fallback para proveedores con marca única.
// Correr PRIMERO completarMarcasDryRun() para revisar, luego completarMarcasEnVentas() para aplicar.

function completarMarcasDryRun() {
  var skuABrand = _buildSkuABrand();
  var sheet = getVentasSheet();
  var data  = sheet.getDataRange().getValues();
  var cambios = 0, sinMatch = 0;
  for (var i = 1; i < data.length; i++) {
    var row = data[i];
    var existing = String(row[24] || '').trim();
    if (existing) continue;
    var sku   = String(row[6]  || '').trim();
    var prov  = String(row[12] || '').trim();
    var brand = skuABrand[sku] || '';
    if (!brand) {
      var mp = Object.keys(MARCA_A_PROVEEDOR).filter(function(m) { return MARCA_A_PROVEEDOR[m] === prov; });
      if (mp.length === 1) brand = mp[0];
    }
    if (brand) {
      Logger.log('Fila ' + (i+1) + ' | SKU:' + sku + ' → "' + brand + '"  (prov: ' + prov + ')');
      cambios++;
    } else {
      Logger.log('Fila ' + (i+1) + ' | SKU:' + sku + ' → SIN MATCH  (prov: ' + prov + ')');
      sinMatch++;
    }
  }
  Logger.log('=== DRY RUN: ' + cambios + ' marcas a completar, ' + sinMatch + ' sin match. Ejecutá completarMarcasEnVentas() para aplicar. ===');
}

function _buildSkuABrand() {
  var skuABrand = {};
  for (var page = 1; page <= 20; page++) {
    var resp = UrlFetchApp.fetch(
      'https://api.tiendanube.com/v1/' + CONFIG.STORE_ID + '/products?per_page=200&page=' + page,
      { headers: { 'Authentication': 'bearer ' + CONFIG.API_TOKEN, 'User-Agent': CONFIG.TIENDA_NOMBRE }, muteHttpExceptions: true }
    );
    if (resp.getResponseCode() !== 200) break;
    var prods = JSON.parse(resp.getContentText());
    if (!prods || !prods.length) break;
    prods.forEach(function(p) {
      var brand = String(p.brand || '').trim().toUpperCase();
      if (!brand) return;
      (p.variants || []).forEach(function(v) {
        var sku = String(v.sku || '').trim();
        if (sku) skuABrand[sku] = brand;
      });
    });
    if (prods.length < 200) break;
  }
  Logger.log('SKUs mapeados desde TiendaNube: ' + Object.keys(skuABrand).length);
  return skuABrand;
}

function completarMarcasEnVentas() {
  var skuABrand = _buildSkuABrand();
  var sheet = getVentasSheet();
  var data  = sheet.getDataRange().getValues();

  // Asegurar header en col Y (columna 25, índice 24)
  if (!String(data[0][24] || '').trim()) {
    sheet.getRange(1, 25).setValue('Marca');
  }

  // 2. Preparar valores para col Y de todas las filas (batch write)
  var colY = data.slice(1).map(function(row) {
    var existing = String(row[24] || '').trim();
    if (existing) return [existing]; // ya tiene marca, mantener

    var sku  = String(row[6]  || '').trim(); // col G
    var prov = String(row[12] || '').trim(); // col M
    var brand = skuABrand[sku] || '';

    // Fallback: proveedor con exactamente 1 marca en el mapeo
    if (!brand) {
      var marcasDeProv = Object.keys(MARCA_A_PROVEEDOR).filter(function(m) {
        return MARCA_A_PROVEEDOR[m] === prov;
      });
      if (marcasDeProv.length === 1) brand = marcasDeProv[0];
    }
    return [brand];
  });

  if (colY.length > 0) {
    sheet.getRange(2, 25, colY.length, 1).setValues(colY);
  }

  var completadas = colY.filter(function(v) { return v[0]; }).length;
  var vacias      = colY.length - completadas;
  Logger.log('Completadas: ' + completadas + ' | Sin match: ' + vacias + ' de ' + colY.length + ' filas.');
  try { CacheService.getScriptCache().remove('DASHBOARD_V1'); } catch(e) {}
}

// ── PROMO: agregar texto de aporte 100% a la escuela ─────────────────────────
// Correr primero agregarPromoAporteEscuelaDryRun() para ver qué productos se van a tocar.
// Cuando estés conforme, correr agregarPromoAporteEscuela() para aplicar.

var PROMO_MARCA   = 'MIX Y FRUTOS SECOS';
var PROMO_MARCA_NORM = 'MIX Y FRUTOS SECOS'; // sin tildes, todo uppercase
var PROMO_MARCA_ALT  = 'MIX Y FRUTOS SECOS';  // variante alternativa si TN la tiene diferente

var PROMO_HTML =
  '<p><strong>🌼✨ PROMO ESPECIAL ✨🌼</strong></p>' +
  '<p>🏫💛 Durante el tiempo que dura esta promoción, el <strong>aporte va 100% a la Escuela Dandelion</strong>. ¡Gracias por ser parte!</p>' +
  '<p>🏪📍 Hasta fin de año, estos productos <strong>solo se retiran por la Tienda de Primaria</strong>.</p>';

function _normBrand(s) {
  return String(s || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
}

function agregarPromoAporteEscuelaDryRun() {
  _promoAporteEscuela(true);
}

function agregarPromoAporteEscuela() {
  _promoAporteEscuela(false);
}

function quitarPromoAporteEscuelaDryRun() {
  _quitarPromoAporteEscuela(true);
}

function quitarPromoAporteEscuela() {
  _quitarPromoAporteEscuela(false);
}

function _promoAporteEscuela(dryRun) {
  var url  = 'https://api.tiendanube.com/v1/' + CONFIG.STORE_ID + '/products?per_page=200';
  var resp = UrlFetchApp.fetch(url, { headers: _tnHeaders(), muteHttpExceptions: true });
  var productos = JSON.parse(resp.getContentText());

  var encontrados = 0;
  var modificados = 0;

  productos.forEach(function(p) {
    if (_normBrand(p.brand) !== _normBrand(PROMO_MARCA)) return;
    encontrados++;

    var nombre  = typeof p.name        === 'object' ? (p.name.es        || '') : (p.name        || '');
    var descOld = typeof p.description === 'object' ? (p.description.es || '') : (p.description || '');

    // Si ya tiene el bloque exacto actualizado → saltear
    if (descOld.indexOf(PROMO_HTML) !== -1) {
      Logger.log('[AL DÍA] ' + nombre + ' (id ' + p.id + ') — ya tiene la versión actual');
      return;
    }

    // Si tiene una versión vieja del bloque → reemplazarla
    var PROMO_MARCA_VIEJA = '<p><strong>🌼✨ PROMO ESPECIAL ✨🌼</strong></p>';
    var descNew;
    if (descOld.indexOf(PROMO_MARCA_VIEJA) !== -1) {
      // Reemplazar desde el inicio del bloque viejo hasta antes del contenido real
      var idxVieja = descOld.indexOf(PROMO_MARCA_VIEJA);
      var descSinPromo = descOld.slice(idxVieja);
      // El contenido real empieza después de la última línea del bloque viejo
      // Buscamos el primer <p> que no forme parte de la promo
      var idxFinPromo = descSinPromo.indexOf('</p>', descSinPromo.indexOf('</p>') + 1) + 4;
      var resto = descSinPromo.slice(idxFinPromo).replace(/^\n+/, '');
      descNew = PROMO_HTML + (resto ? '\n' + resto : '');
      Logger.log((dryRun ? '[DRY RUN actualizar] ' : '[ACTUALIZANDO] ') + nombre + ' (id ' + p.id + ')');
    } else {
      descNew = PROMO_HTML + (descOld ? '\n' + descOld : '');
      Logger.log((dryRun ? '[DRY RUN nuevo] ' : '[APLICANDO] ') + nombre + ' (id ' + p.id + ')');
    }
    Logger.log((dryRun ? '[DRY RUN] ' : '[APLICANDO] ') + nombre + ' (id ' + p.id + ')');

    if (!dryRun) {
      var payload = JSON.stringify({ description: { es: descNew } });
      var r = UrlFetchApp.fetch('https://api.tiendanube.com/v1/' + CONFIG.STORE_ID + '/products/' + p.id, {
        method: 'put',
        headers: _tnHeaders(),
        payload: payload,
        muteHttpExceptions: true
      });
      Logger.log('  → HTTP ' + r.getResponseCode());
      Utilities.sleep(400);
    }
    modificados++;
  });

  Logger.log('--- Marca "' + PROMO_MARCA + '": ' + encontrados + ' productos encontrados, ' + modificados + (dryRun ? ' para modificar.' : ' modificados.'));
}

function _quitarPromoAporteEscuela(dryRun) {
  var url  = 'https://api.tiendanube.com/v1/' + CONFIG.STORE_ID + '/products?per_page=200';
  var resp = UrlFetchApp.fetch(url, { headers: _tnHeaders(), muteHttpExceptions: true });
  var productos = JSON.parse(resp.getContentText());

  var modificados = 0;

  productos.forEach(function(p) {
    if (_normBrand(p.brand) !== _normBrand(PROMO_MARCA)) return;

    var nombre  = typeof p.name        === 'object' ? (p.name.es        || '') : (p.name        || '');
    var descOld = typeof p.description === 'object' ? (p.description.es || '') : (p.description || '');

    if (descOld.indexOf('PROMO ESPECIAL') === -1) return;

    var descNew = descOld.replace(PROMO_HTML, '').replace(/^\n+/, '');
    Logger.log((dryRun ? '[DRY RUN] ' : '[QUITANDO] ') + nombre + ' (id ' + p.id + ')');

    if (!dryRun) {
      var payload = JSON.stringify({ description: { es: descNew } });
      var r = UrlFetchApp.fetch('https://api.tiendanube.com/v1/' + CONFIG.STORE_ID + '/products/' + p.id, {
        method: 'put',
        headers: _tnHeaders(),
        payload: payload,
        muteHttpExceptions: true
      });
      Logger.log('  → HTTP ' + r.getResponseCode());
      Utilities.sleep(400);
    }
    modificados++;
  });

  Logger.log('Promo quitada de ' + modificados + (dryRun ? ' productos (dry run).' : ' productos.'));
}

// ─── REMITO: actualizar stock desde distribución de remito ───────────────────
function _actualizarStockRemito(email, norden, items) {
  var user = _authGestion(email);
  if (!user) return { ok: false, error: 'Sin permiso.' };

  // Mapa SKU → {productId, variantId, esInfinito} desde TiendaNube
  var skuMap = {};
  for (var page = 1; page <= 20; page++) {
    var resp = UrlFetchApp.fetch(
      'https://api.tiendanube.com/v1/' + CONFIG.STORE_ID + '/products?per_page=200&page=' + page + '&fields=id,name,variants',
      { headers: _tnHeaders(), muteHttpExceptions: true }
    );
    if (resp.getResponseCode() !== 200) break;
    var prods = JSON.parse(resp.getContentText());
    if (!prods || !prods.length) break;
    prods.forEach(function(p) {
      (p.variants || []).forEach(function(v) {
        if (!v.sku) return;
        skuMap[String(v.sku).trim()] = {
          productId:  String(p.id),
          variantId:  String(v.id),
          nombre:     v.sku,
          esInfinito: (v.stock === null || v.stock_management === false)
        };
      });
    });
    if (prods.length < 200) break;
  }

  var overrides = leerOverridesStock();
  var resultados = [];

  items.forEach(function(item) {
    var sku  = String(item.sku || '').trim();
    var info = skuMap[sku];
    if (!info) { resultados.push({ sku: sku, ok: false, error: 'SKU no encontrado en TiendaNube' }); return; }
    if (info.esInfinito) { resultados.push({ sku: sku, ok: true, omitido: true }); return; }

    var clave     = info.productId + '_' + info.variantId;
    var ov        = overrides[clave] || {};
    var stockPAct = (ov.stockP !== null && ov.stockP !== undefined) ? ov.stockP : 0;
    var stockSAct = (ov.stockS !== null && ov.stockS !== undefined) ? ov.stockS : 0;
    var totalAct  = stockPAct + stockSAct;
    var nuevaP    = stockPAct + (parseInt(item.cantP) || 0);
    var nuevaS    = stockSAct + (parseInt(item.cantS) || 0);

    var r = apiUpdateStockUbicaciones(email, info.productId, info.variantId, sku, String(nuevaP), String(nuevaS), String(totalAct));
    if (r.ok) registrarAuditLog(email, 'StockRemito', norden, sku, totalAct, nuevaP + nuevaS);
    resultados.push({ sku: sku, ok: r.ok, error: r.ok ? null : (r.error || 'Error') });
  });

  var errores = resultados.filter(function(r){ return !r.ok && !r.omitido; });
  return { ok: errores.length === 0, resultados: resultados };
}

// ─── REPROCESAR APORTE MANUAL ────────────────────────────────────────────────
// Recalcula cols U (aporte grado), V (grado destino) y W (aporte escuela)
// en la hoja Ventas para los pedidos indicados, aplicando el grado pasado manualmente.
// body.ordenes: [{norden: '12345', grado: '2do'}, ...]
// Columnas Ventas (1-based): B=2 nro pedido, G=7 SKU, H=8 qty, N=14 costo,
//   O=15 totalPagadoLinea, P=16 netoLinea, U=21 aporteGrado, V=22 gradoDestino, W=23 aporteEscuela
function apiReprocesarAporte(email, ordenes) {
  var user = _authGestion(email);
  if (!user || user.role !== 'ADMIN') return { ok: false, error: 'Solo admins pueden reprocesar aportes.' };
  if (!ordenes || !ordenes.length)    return { ok: false, error: 'No se recibieron órdenes.' };

  var ss        = SpreadsheetApp.openById(CONFIG.VENTAS_SHEET_ID);
  var sheet     = ss.getSheetByName('Ventas');
  var data      = sheet.getDataRange().getValues();
  var config    = leerConfigProductos();
  var resultados = [];

  ordenes.forEach(function(item) {
    var norden = String(item.norden || '').trim();
    var grado  = normalizarGradoGAS(String(item.grado || '').trim());
    if (!norden || !grado || grado === '(Sin observaciones)') {
      resultados.push({ norden: norden, ok: false, error: 'Nro de pedido o grado inválido.' });
      return;
    }

    var filasActualizadas = [];
    for (var i = 1; i < data.length; i++) {
      var rowNorden = String(data[i][1] || '').trim(); // col B (índice 1)
      if (rowNorden !== norden) continue;

      var sku             = String(data[i][6]  || '').trim().toUpperCase(); // col G
      var qty             = parseFloat(data[i][7]  || 0);                   // col H
      var costoUnit       = parseFloat(data[i][13] || 0);                   // col N
      var totalPagado     = parseFloat(data[i][14] || 0);                   // col O
      var netoLinea       = parseFloat(data[i][15] || 0);                   // col P
      var aporteGradoAnt  = parseFloat(data[i][20] || 0);                   // col U (antes)
      var gradoAnt        = String(data[i][21]  || '');                      // col V (antes)

      // Fecha del pedido para buscar la regla vigente
      var fechaRaw = data[i][0];
      var fechaOrden = (fechaRaw instanceof Date) ? fechaRaw : new Date(fechaRaw);

      var marcaRaw = String(data[i][24] || '').trim().toUpperCase(); // col Y (marca)
      var regla = buscarRegla(config, sku, fechaOrden)
               || buscarRegla(config, 'MARCA:' + marcaRaw, fechaOrden)
               || buscarRegla(config, 'DEFAULT', fechaOrden);

      if (!regla) {
        resultados.push({ norden: norden, fila: i + 1, ok: false, error: 'Sin regla de aporte para SKU ' + sku });
        continue;
      }

      var nuevoAporteGrado = Math.round(totalPagado * regla.pctGrado);
      var nuevoAporteEscuela;
      if (regla.pctEscuela !== null && regla.pctEscuela !== undefined) {
        nuevoAporteEscuela = Math.round(totalPagado * regla.pctEscuela);
      } else {
        nuevoAporteEscuela = Math.max(0, Math.round(netoLinea - costoUnit * qty - nuevoAporteGrado));
      }

      // Actualizar cols U (21), V (22), W (23) — índices 1-based
      sheet.getRange(i + 1, 21).setValue(nuevoAporteGrado);
      sheet.getRange(i + 1, 22).setValue(grado);
      sheet.getRange(i + 1, 23).setValue(nuevoAporteEscuela);

      registrarAuditLog(email, 'ReprocesarAporte', norden, 'fila' + (i + 1),
        'grado:' + (gradoAnt || 'vacío') + ' aporte:' + aporteGradoAnt,
        'grado:' + grado + ' aporte:' + nuevoAporteGrado);

      filasActualizadas.push({
        fila:              i + 1,
        sku:               sku,
        gradoAntes:        gradoAnt || '(sin grado)',
        gradoDespues:      grado,
        aporteGradoAntes:  aporteGradoAnt,
        aporteGradoDespues: nuevoAporteGrado,
        aporteEscuelaDespues: nuevoAporteEscuela
      });
    }

    if (!filasActualizadas.length) {
      resultados.push({ norden: norden, ok: false, error: 'No se encontraron filas en Ventas para este pedido.' });
    } else {
      resultados.push({ norden: norden, ok: true, filas: filasActualizadas });
    }
  });

  var errores = resultados.filter(function(r){ return !r.ok; });
  return { ok: errores.length === 0, resultados: resultados };
}

// ─── CONSESIÓN: convertir stock infinito → stock fijo ────────────────────────
// A diferencia de _actualizarStockRemito (que suma al stock existente),
// esta función procesa SOLO los items con stock infinito y los convierte
// a stock fijo estableciendo los valores de prim y sec desde cero.
function _establecerStockConsesion(email, norden, items) {
  var user = _authGestion(email);
  if (!user) return { ok: false, error: 'Sin permiso.' };

  var skuMap = {};
  for (var page = 1; page <= 20; page++) {
    var resp = UrlFetchApp.fetch(
      'https://api.tiendanube.com/v1/' + CONFIG.STORE_ID + '/products?per_page=200&page=' + page + '&fields=id,name,variants',
      { headers: _tnHeaders(), muteHttpExceptions: true }
    );
    if (resp.getResponseCode() !== 200) break;
    var prods = JSON.parse(resp.getContentText());
    if (!prods || !prods.length) break;
    prods.forEach(function(p) {
      (p.variants || []).forEach(function(v) {
        if (!v.sku) return;
        skuMap[String(v.sku).trim()] = {
          productId:  String(p.id),
          variantId:  String(v.id),
          esInfinito: (v.stock === null || v.stock_management === false)
        };
      });
    });
    if (prods.length < 200) break;
  }

  var resultados = [];
  items.forEach(function(item) {
    var sku  = String(item.sku || '').trim();
    var info = skuMap[sku];
    if (!info) { resultados.push({ sku: sku, ok: false, error: 'SKU no encontrado en TiendaNube' }); return; }
    if (!info.esInfinito) { resultados.push({ sku: sku, ok: false, error: 'El producto no es stock infinito — usá Actualizar Stock.' }); return; }

    // Para infinito: el stock actual es 0 (nunca hubo stock fijo), establecemos directo
    var cantP = parseInt(item.cantP) || 0;
    var cantS = parseInt(item.cantS) || 0;
    var r = apiUpdateStockUbicaciones(email, info.productId, info.variantId, sku, String(cantP), String(cantS), '0');
    if (r.ok) registrarAuditLog(email, 'StockConsesion', norden, sku, 'infinito', cantP + cantS);
    resultados.push({ sku: sku, ok: r.ok, error: r.ok ? null : (r.error || 'Error') });
  });

  var errores = resultados.filter(function(r){ return !r.ok; });
  return { ok: errores.length === 0, resultados: resultados };
}

// ─── DIAGNÓSTICO: PESOS Y MEDIDAS ────────────────────────────────────────────
// Verifica que todas las variantes activas tengan peso > 0 y dimensiones > 0.
// Las variantes con weight=0 se listan para revisar si son realmente digitales o físicas sin configurar.
function checkPesosYMedidas() {
  var sinPeso = [], sinMedidas = [], ok = 0;

  for (var page = 1; page <= 20; page++) {
    var resp = UrlFetchApp.fetch(
      'https://api.tiendanube.com/v1/' + CONFIG.STORE_ID + '/products?per_page=200&page=' + page,
      { headers: _tnHeaders(), muteHttpExceptions: true }
    );
    if (resp.getResponseCode() !== 200) break;
    var prods = JSON.parse(resp.getContentText());
    if (!prods || !prods.length) break;

    prods.forEach(function(p) {
      var nombre = String((p.name && p.name.es) || p.name || p.id);
      (p.variants || []).forEach(function(v) {
        if (v.visible === false) return; // variante inactiva — ignorar
        var peso  = parseFloat(v.weight  || 0);
        var ancho = parseFloat(v.width   || 0);
        var alto  = parseFloat(v.height  || 0);
        var prof  = parseFloat(v.depth   || 0);
        var sku   = v.sku || ('sin-sku-' + v.id);
        var label = nombre + ' | SKU: ' + sku + ' | variante id: ' + v.id;

        if (peso === 0) {
          sinPeso.push(label);
          return;
        }
        var faltaMedida = (ancho === 0 || alto === 0 || prof === 0);
        if (faltaMedida) sinMedidas.push(label + ' | peso: ' + peso + ' kg | medidas: ' + ancho + 'x' + alto + 'x' + prof);
        else ok++;
      });
    });

    if (prods.length < 200) break;
  }

  Logger.log('=== checkPesosYMedidas ===');
  Logger.log('OK (peso + medidas completos): ' + ok);
  Logger.log('Sin peso (weight=0 — revisar si son digitales o físicos sin configurar): ' + sinPeso.length);
  sinPeso.forEach(function(l) { Logger.log('  SIN PESO: ' + l); });
  Logger.log('Sin medidas (tienen peso pero faltan dimensiones): ' + sinMedidas.length);
  sinMedidas.forEach(function(l) { Logger.log('  SIN MEDIDAS: ' + l); });
  Logger.log('=========================');
}

// Variantes con peso pero sin dimensiones, agrupadas por medidas a setear.
// Anotador Sol de Papel: completar width/height/depth cuando se tengan las medidas.
var _MEDIDAS_A_SETEAR = [
  { variantIds: [1581381560, 1581386730, 1581393481, 1581395209, 1581397058,
                 1581398773, 1581400729, 1581405112, 1583174078, 1592615172],
    width: 20, height: 20, depth: 3,
    label: 'Frutos secos 500g' },
  { variantIds: [1621864507, 1629132531], width: 11, height: 17.5, depth: 1.5,
    label: 'Anotador Sol de Papel 2027' },
];

function setMedidasFaltantesDryRun() { _setMedidas(true);  }
function setMedidasFaltantes()        { _setMedidas(false); }

function _setMedidas(dryRun) {
  // Construir mapa variantId → {productId, nombre}
  var varMap = {};
  for (var page = 1; page <= 20; page++) {
    var resp = UrlFetchApp.fetch(
      'https://api.tiendanube.com/v1/' + CONFIG.STORE_ID + '/products?per_page=200&page=' + page,
      { headers: _tnHeaders(), muteHttpExceptions: true }
    );
    if (resp.getResponseCode() !== 200) break;
    var prods = JSON.parse(resp.getContentText());
    if (!prods || !prods.length) break;
    prods.forEach(function(p) {
      (p.variants || []).forEach(function(v) {
        varMap[v.id] = { productId: p.id, nombre: String((p.name && p.name.es) || p.name || p.id) };
      });
    });
    if (prods.length < 200) break;
  }

  var total = 0, errores = 0;
  _MEDIDAS_A_SETEAR.forEach(function(grupo) {
    grupo.variantIds.forEach(function(vid) {
      var info = varMap[vid];
      if (!info) { Logger.log('[ERROR] variante id ' + vid + ' no encontrada en TiendaNube'); errores++; return; }
      var label = (dryRun ? '[DRY RUN] ' : '[ACTUALIZANDO] ') +
                  grupo.label + ' — ' + info.nombre + ' (var ' + vid + ') → ' +
                  grupo.width + 'x' + grupo.height + 'x' + grupo.depth + ' cm';
      Logger.log(label);
      if (!dryRun) {
        var payload = JSON.stringify({ width: grupo.width, height: grupo.height, depth: grupo.depth });
        var r = UrlFetchApp.fetch(
          'https://api.tiendanube.com/v1/' + CONFIG.STORE_ID + '/products/' + info.productId + '/variants/' + vid,
          { method: 'put', headers: _tnHeaders(), payload: payload, muteHttpExceptions: true }
        );
        Logger.log('  → HTTP ' + r.getResponseCode());
        Utilities.sleep(300);
      }
      total++;
    });
  });
  Logger.log('=== ' + (dryRun ? 'DRY RUN' : 'LISTO') + ': ' + total + ' variantes procesadas, ' + errores + ' errores ===');
}

// ── AUDIT LOG ─────────────────────────────────────────────────────────────────

function listarVariantesSinPeso() {
  var page = 1, sinPeso = [], total = 0;
  while (true) {
    var url  = 'https://api.tiendanube.com/v1/' + CONFIG.STORE_ID + '/products?per_page=50&page=' + page;
    var resp = UrlFetchApp.fetch(url, { headers: _tnHeaders(), muteHttpExceptions: true });
    var productos = JSON.parse(resp.getContentText());
    if (!Array.isArray(productos) || !productos.length) break;
    productos.forEach(function(p) {
      (p.variants || []).forEach(function(v) {
        total++;
        var sinW = !parseFloat(v.weight || 0);
        var sinD = !parseFloat(v.depth  || 0) && !parseFloat(v.width || 0) && !parseFloat(v.height || 0);
        if (sinW || sinD) {
          sinPeso.push({
            producto:  p.name && (p.name.es || p.name.es_ar || Object.values(p.name)[0] || ''),
            sku:       v.sku || '',
            peso:      v.weight || 0,
            largo:     v.depth  || 0,
            ancho:     v.width  || 0,
            alto:      v.height || 0
          });
        }
      });
    });
    if (productos.length < 50) break;
    page++;
  }
  Logger.log('=== Variantes sin peso o dimensiones: ' + sinPeso.length + ' / ' + total + ' ===');
  sinPeso.forEach(function(v) {
    Logger.log('• ' + v.producto + ' [' + v.sku + '] — peso:' + v.peso + 'kg  ' + v.largo + 'x' + v.ancho + 'x' + v.alto + 'cm');
  });
}
// ── ENVIA.COM ETIQUETAS ──────────────────────────────────────────────────────

function getOrderEnvioData(orderId) {
  var order = fetchOrder(String(orderId));
  if (!order || !order.id) return { ok: false, error: 'Orden no encontrada' };

  var items      = order.products || [];
  var pesoTotal  = 0;
  var altoTotal  = 0;
  var largoMax   = 0;
  var anchoMax   = 0;
  var partes     = [];

  items.forEach(function(item) {
    var qty    = parseInt(item.quantity || 1);
    var nombre = item.name || '';
    if (nombre) partes.push(nombre + (qty > 1 ? ' x' + qty : ''));
    try {
      var url  = 'https://api.tiendanube.com/v1/' + CONFIG.STORE_ID + '/products/' + item.product_id + '/variants/' + item.variant_id;
      var resp = UrlFetchApp.fetch(url, { headers: _tnHeaders(), muteHttpExceptions: true });
      if (resp.getResponseCode() === 200) {
        var v = JSON.parse(resp.getContentText());
        pesoTotal += parseFloat(v.weight || 0) * qty;
        altoTotal += parseFloat(v.height || 0) * qty;
        var l = parseFloat(v.depth || 0);
        var a = parseFloat(v.width || 0);
        if (l > largoMax) largoMax = l;
        if (a > anchoMax) anchoMax = a;
      }
    } catch(e) {}
  });

  return {
    ok:        true,
    contenido: partes.join(', ') || 'Productos agroecologicos',
    peso:      pesoTotal > 0.1  ? Math.round(pesoTotal * 100) / 100 : 0.5,
    largo:     largoMax  > 5    ? Math.round(largoMax)               : 20,
    ancho:     anchoMax  > 5    ? Math.round(anchoMax)               : 15,
    alto:      altoTotal > 5    ? Math.round(altoTotal)              : 10
  };
}

// ──────────────────────────────────────────────────────────
// ETIQUETAS MANUALES — adjuntar PDF de envio (upload a Drive)

function _getEtiquetasFolder() {
  var id = _P.getProperty('ETIQUETAS_FOLDER_ID');
  if (id) {
    try { return DriveApp.getFolderById(id); } catch(e) {}
  }
  var folder = DriveApp.createFolder('Etiquetas Envio DdL');
  _P.setProperty('ETIQUETAS_FOLDER_ID', folder.getId());
  return folder;
}

function adjuntarEtiqueta(body) {
  var email = (body.email || '').toLowerCase().trim();
  var user = AUTH_EMAILS[email];
  if (!user || (user.role !== 'ADMIN' && user.role !== 'DESPACHANTE'))
    return { ok: false, error: 'Sin permiso.' };
  var orderId = String(body.orderId || '');
  var numero  = String(body.numero  || orderId);
  var base64  = body.base64 || '';
  if (!orderId || !base64) return { ok: false, error: 'Datos incompletos.' };

  var blob = Utilities.newBlob(Utilities.base64Decode(base64), 'application/pdf', 'Etiqueta-' + numero + '.pdf');
  var file = _getEtiquetasFolder().createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  var url = 'https://drive.google.com/file/d/' + file.getId() + '/view';

  var sheet = SpreadsheetApp.openById(CONFIG.VENTAS_SHEET_ID).getSheetByName('Retiros');
  var data  = sheet.getDataRange().getValues();
  for (var i = 0; i < data.length; i++) {
    if (String(data[i][0]) === orderId) {
      sheet.getRange(i + 1, 16).setValue(url);
      _invalidarCacheRetiros();
      return { ok: true, labelUrl: url };
    }
  }
  return { ok: false, error: 'Orden no encontrada en Retiros.' };
}

function eliminarEtiqueta(body) {
  var email = (body.email || '').toLowerCase().trim();
  var user = AUTH_EMAILS[email];
  if (!user || (user.role !== 'ADMIN' && user.role !== 'DESPACHANTE'))
    return { ok: false, error: 'Sin permiso.' };
  var orderId = String(body.orderId || '');
  if (!orderId) return { ok: false, error: 'orderId requerido.' };

  var sheet = SpreadsheetApp.openById(CONFIG.VENTAS_SHEET_ID).getSheetByName('Retiros');
  var data  = sheet.getDataRange().getValues();
  for (var i = 0; i < data.length; i++) {
    if (String(data[i][0]) === orderId) {
      sheet.getRange(i + 1, 16).setValue('');
      _invalidarCacheRetiros();
      return { ok: true };
    }
  }
  return { ok: false, error: 'Orden no encontrada.' };
}

var _ENVIA_API = 'https://api.envia.com';

function testGenerarEtiqueta() {
  var NUMERO_ORDEN = 830;
  var ss    = SpreadsheetApp.openById(CONFIG.VENTAS_SHEET_ID);
  var sheet = ss.getSheetByName('Retiros');
  var data  = sheet.getDataRange().getValues();
  var ordenId = null;
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][1]) === String(NUMERO_ORDEN)) { ordenId = String(data[i][0]); break; }
  }
  if (!ordenId) { Logger.log('No se encontró la orden #' + NUMERO_ORDEN + ' en Retiros'); return; }
  Logger.log('ID interno: ' + ordenId);
  var resultado = generarEtiquetaEnvia({ orderId: ordenId, peso: 0.5, largo: 20, ancho: 15, alto: 10, contenido: 'Cremas de Cuerpo' });
  Logger.log('RESULTADO: ' + JSON.stringify(resultado));
}

function testListarCarriers() {
  var order = fetchOrder('2121147069');
  var origen  = _enviaOrigen();
  var destino = _enviaDestino(order);
  var paquete = [{ type:'box', content:'test', amount:1, declaredValue:1000, weight:0.5, weightUnit:'KG', lengthUnit:'CM', dimensions:{ length:20, width:15, height:10 } }];
  var carriers = ['andreani','oca','correoargentino','treggo','laargen','moova'];
  carriers.forEach(function(carrier) {
    var payload = { origin:origen, destination:destino, packages:paquete, shipment:{ carrier:carrier, type:1 } };
    var resp = UrlFetchApp.fetch(_ENVIA_API + '/ship/rate/', {
      method:'post', contentType:'application/json',
      headers:_enviaHeaders(), payload:JSON.stringify(payload), muteHttpExceptions:true
    });
    Logger.log(carrier + ' → ' + resp.getResponseCode() + ': ' + resp.getContentText().substring(0, 200));
  });
}

function _enviaHeaders() {
  return {
    'Authorization': 'Bearer ' + _P.getProperty('ENVIA_TOKEN'),
    'Content-Type':  'application/json'
  };
}

function _enviaOrigen() {
  var json = _P.getProperty('ENVIA_ORIGEN');
  if (!json) throw new Error('Falta ENVIA_ORIGEN en PropertiesService');
  return JSON.parse(json);
}

var _AR_PROVINCIAS = {
  'Buenos Aires': 'B', 'Ciudad Autónoma de Buenos Aires': 'C', 'CABA': 'C',
  'Catamarca': 'K', 'Chaco': 'H', 'Chubut': 'U', 'Córdoba': 'X', 'Corrientes': 'W',
  'Entre Ríos': 'E', 'Formosa': 'P', 'Jujuy': 'Y', 'La Pampa': 'L', 'La Rioja': 'F',
  'Mendoza': 'M', 'Misiones': 'N', 'Neuquén': 'Q', 'Río Negro': 'R', 'Salta': 'A',
  'San Juan': 'J', 'San Luis': 'D', 'Santa Cruz': 'Z', 'Santa Fe': 'S',
  'Santiago del Estero': 'G', 'Tierra del Fuego': 'V', 'Tucumán': 'T'
};

function _provinciaCode(nombre) {
  if (!nombre) return '';
  return _AR_PROVINCIAS[nombre] || _AR_PROVINCIAS[nombre.trim()] || nombre.substring(0, 2).toUpperCase();
}

function _enviaDestino(order) {
  var addr = order.shipping_address || {};
  return {
    name:       order.contact_name  || addr.name  || '',
    phone:      order.contact_phone || addr.phone || '0',
    email:      order.contact_email || '',
    street:     addr.address  || '',
    number:     addr.number   || 'S/N',
    district:   addr.floor    || '',
    city:       addr.city     || '',
    state:      _provinciaCode(addr.province || ''),
    country:    'AR',
    postalCode: addr.zipcode  || ''
  };
}

function generarEtiquetaEnvia(body) {
  var order = fetchOrder(String(body.orderId || ''));
  if (!order || !order.id) return { ok: false, error: 'No se pudo obtener la orden ' + body.orderId };

  var origen  = _enviaOrigen();
  var destino = _enviaDestino(order);
  var paquete = [{
    type:          'box',
    content:       String(body.contenido || 'Productos agroecologicos'),
    amount:        1,
    declaredValue: parseFloat(order.total || 0) || 1000,
    weight:        parseFloat(body.peso  || 1),
    weightUnit:    'KG',
    lengthUnit:    'CM',
    dimensions: {
      length: parseFloat(body.largo || 20),
      width:  parseFloat(body.ancho || 15),
      height: parseFloat(body.alto  || 10)
    }
  }];

  // Cotizar los 3 carriers disponibles y elegir el más barato
  var _CARRIERS = [
    { carrier: 'andreani',       service: 'ground'        },
    { carrier: 'oca',            service: 'oca_PP'        },
    { carrier: 'correoArgentino',service: 'standard_dom'  }
  ];
  var opciones = [];
  _CARRIERS.forEach(function(c) {
    var ratePayload = { origin:origen, destination:destino, packages:paquete, shipment:{ carrier:c.carrier, service:c.service, type:1 } };
    var rateResp = UrlFetchApp.fetch(_ENVIA_API + '/ship/rate/', {
      method:'post', contentType:'application/json',
      headers:_enviaHeaders(), payload:JSON.stringify(ratePayload), muteHttpExceptions:true
    });
    var rb = JSON.parse(rateResp.getContentText());
    var items = Array.isArray(rb) ? rb : (rb.data || []);
    items.forEach(function(r) { opciones.push(r); });
    Logger.log('[envia] rate ' + c.carrier + ': ' + rateResp.getResponseCode() + ' opciones: ' + items.length);
  });
  if (!opciones.length) return { ok: false, error: 'Sin tarifas disponibles para esta ruta' };

  opciones.sort(function(a, b) { return (a.totalPrice || 999999) - (b.totalPrice || 999999); });
  var mejor = opciones[0];

  var genPayload = {
    origin:      origen,
    destination: destino,
    packages:    paquete,
    shipment: {
      carrier: mejor.carrier,
      service: mejor.service,
      type:    1
    },
    settings: {
      printFormat: 'PDF',
      printSize:   'PAPER_4X6',
      comments:    'Tienda Diente de Leon — Orden #' + (order.number || body.orderId)
    }
  };
  var genResp = UrlFetchApp.fetch(_ENVIA_API + '/ship/generate/', {
    method:             'post',
    contentType:        'application/json',
    headers:            _enviaHeaders(),
    payload:            JSON.stringify(genPayload),
    muteHttpExceptions: true
  });
  Logger.log('[envia] generate status: ' + genResp.getResponseCode() + ' body: ' + genResp.getContentText().substring(0, 400));
  var genResult = JSON.parse(genResp.getContentText());

  var d = genResult.data && genResult.data[0];
  if (!d) return { ok: false, error: 'Error al generar etiqueta', raw: genResult };

  _guardarTrackingRetiro(String(body.orderId), d.trackingNumber, d.label, String(d.shipmentId || ''));

  return {
    ok:             true,
    label:          d.label,
    trackingNumber: d.trackingNumber,
    shipmentId:     String(d.shipmentId || ''),
    trackUrl:       d.trackUrl || ('https://envia.com/rastreo?label=' + d.trackingNumber + '&cntry_code=ar'),
    carrier:        mejor.carrier,
    carrierLabel:   mejor.carrierDescription || mejor.carrierLabel || mejor.carrier,
    totalPrice:     d.totalPrice || mejor.totalPrice
  };
}

function _guardarTrackingRetiro(orderId, tracking, labelUrl, shipmentId) {
  try {
    var ss    = SpreadsheetApp.openById(CONFIG.VENTAS_SHEET_ID);
    var sheet = ss.getSheetByName('Retiros');
    if (!sheet) return;
    var data = sheet.getDataRange().getValues();
    for (var i = 1; i < data.length; i++) {
      if (String(data[i][0]) === String(orderId)) {
        sheet.getRange(i + 1, 15).setValue(tracking);
        sheet.getRange(i + 1, 16).setValue(labelUrl);
        if (shipmentId) sheet.getRange(i + 1, 17).setValue(shipmentId);
        _invalidarCacheRetiros();
        return;
      }
    }
  } catch(e) { Logger.log('_guardarTrackingRetiro error: ' + e); }
}

function cancelarEtiquetaEnvia(body) {
  var orderId    = String(body.orderId || '');
  var shipmentId = String(body.shipmentId || '');
  if (!shipmentId) return { ok: false, error: 'Falta shipmentId' };

  var resp = UrlFetchApp.fetch(_ENVIA_API + '/ship/generate/' + shipmentId, {
    method:             'delete',
    headers:            _enviaHeaders(),
    muteHttpExceptions: true
  });
  Logger.log('[envia] cancel status: ' + resp.getResponseCode() + ' body: ' + resp.getContentText().substring(0, 300));
  var result = JSON.parse(resp.getContentText());

  if (resp.getResponseCode() === 200 && result.meta !== 'error') {
    _guardarTrackingRetiro(orderId, '', '', '');
    return { ok: true };
  }
  return { ok: false, error: result.error && result.error.message || 'Error al cancelar', raw: result };
}

function solicitarColectaEnvia(body) {
  var orderId    = String(body.orderId || '');
  var shipmentId = parseInt(body.shipmentId || '0');
  var fecha      = String(body.fecha || '');
  if (!shipmentId) return { ok: false, error: 'Falta shipmentId' };
  if (!fecha)      return { ok: false, error: 'Falta fecha de colecta' };

  var origen = _enviaOrigen();
  var payload = {
    shipments:   [shipmentId],
    pickup_date: fecha,
    origin:      origen
  };
  var resp = UrlFetchApp.fetch(_ENVIA_API + '/ship/pickup/', {
    method: 'post', contentType: 'application/json',
    headers: _enviaHeaders(), payload: JSON.stringify(payload), muteHttpExceptions: true
  });
  var result = JSON.parse(resp.getContentText());
  Logger.log('[colecta] status: ' + resp.getResponseCode() + ' body: ' + resp.getContentText().substring(0, 400));

  if (result.meta === 'error') {
    return { ok: false, error: result.error && result.error.message || 'Error al solicitar colecta', raw: result };
  }
  _guardarColectaRetiro(orderId, fecha);
  return { ok: true, fecha: fecha, data: result.data || result };
}

function _guardarColectaRetiro(orderId, fecha) {
  try {
    var ss    = SpreadsheetApp.openById(CONFIG.VENTAS_SHEET_ID);
    var sheet = ss.getSheetByName('Retiros');
    if (!sheet) return;
    var data = sheet.getDataRange().getValues();
    for (var i = 1; i < data.length; i++) {
      if (String(data[i][0]) === String(orderId)) {
        sheet.getRange(i + 1, 18).setValue(fecha);
        _invalidarCacheRetiros();
        return;
      }
    }
  } catch(e) { Logger.log('_guardarColectaRetiro error: ' + e); }
}

function testSolicitarColecta() {
  Logger.log('Generando etiqueta de prueba...');
  var gen = generarEtiquetaEnvia({ orderId: '2121147069', peso: 1.5, largo: 20, ancho: 15, alto: 15, contenido: 'Cremas de Cuerpo' });
  if (!gen.ok) { Logger.log('ERROR generando etiqueta: ' + JSON.stringify(gen)); return; }
  var shipmentId = parseInt(gen.shipmentId);
  Logger.log('ShipmentId: ' + shipmentId + ' — Tracking: ' + gen.trackingNumber);

  var manana = new Date();
  manana.setDate(manana.getDate() + 1);
  var fecha = Utilities.formatDate(manana, 'America/Argentina/Cordoba', 'yyyy-MM-dd');

  var res = solicitarColectaEnvia({ orderId: '2121147069', shipmentId: String(shipmentId), fecha: fecha });
  Logger.log('Resultado colecta: ' + JSON.stringify(res));
}

// ── FIN ENVIA.COM ────────────────────────────────────────────────────────────

function registrarAuditLog(email, recurso, id, campo, antes, despues) {
  var ss = SpreadsheetApp.openById('1rmhUy8dMrV48aCe4BJoayCavSlPtj36oW909m_FWGsY');
  var sh = ss.getSheetByName('AuditLog');
  if (!sh) {
    sh = ss.insertSheet('AuditLog');
    sh.appendRow(['Timestamp', 'Email', 'Recurso', 'ID', 'Campo', 'Antes', 'Después']);
    sh.setFrozenRows(1);
    sh.getRange('A1:G1').setFontWeight('bold');
  }
  var maxLen = campo === 'descripcion' ? 5000 : 500;
  sh.appendRow([new Date(), email, recurso, String(id), campo,
    String(antes).substring(0, maxLen), String(despues).substring(0, maxLen)]);
  // Purgar filas con más de 30 días
  var limite = new Date();
  limite.setDate(limite.getDate() - 30);
  var data = sh.getDataRange().getValues();
  for (var i = data.length - 1; i >= 1; i--) {
    if (data[i][0] instanceof Date && data[i][0] < limite) sh.deleteRow(i + 1);
  }
}

function _handleTiendaNubeOAuth(code) {
  var ps           = PropertiesService.getScriptProperties();
  var clientId     = ps.getProperty('TN_CLIENT_ID');
  var clientSecret = ps.getProperty('TN_CLIENT_SECRET');
  if (!clientId || !clientSecret) {
    return HtmlService.createHtmlOutput('<p style="font-family:sans-serif;padding:24px;color:red">Faltan TN_CLIENT_ID o TN_CLIENT_SECRET en Script Properties.</p>');
  }
  var resp = UrlFetchApp.fetch('https://www.tiendanube.com/apps/authorize/token', {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({ client_id: clientId, client_secret: clientSecret, grant_type: 'authorization_code', code: code }),
    muteHttpExceptions: true
  });
  if (resp.getResponseCode() !== 200) {
    return HtmlService.createHtmlOutput('<p style="font-family:sans-serif;padding:24px;color:red">Error TiendaNube: ' + resp.getContentText() + '</p>');
  }
  var data = JSON.parse(resp.getContentText());
  if (!data.access_token) {
    return HtmlService.createHtmlOutput('<p style="font-family:sans-serif;padding:24px;color:red">Respuesta inesperada: ' + resp.getContentText() + '</p>');
  }
  ps.setProperty('TN_API_TOKEN', data.access_token);
  return HtmlService.createHtmlOutput(
    '<p style="font-family:sans-serif;padding:24px;color:#3a7d44">' +
    '<strong>Token actualizado correctamente.</strong><br>' +
    'Store ID: ' + (data.user_id || '-') + '<br>' +
    'Ya podes cerrar esta ventana.</p>'
  );
}

// ──────────────────────────────────────────────────────────
// DIAGNÓSTICO: Pedidos pagados en TN que no fueron procesados
// Correr desde el editor GAS (sin parámetros = revisa hoy + ayer)
// ──────────────────────────────────────────────────────────
function checkPedidosPendientesHoy() {
  // Busca pedidos de las últimas 48h para cubrir el ventana del token revocado
  var desde = new Date();
  desde.setDate(desde.getDate() - 2);
  var desdeStr = Utilities.formatDate(desde, 'America/Argentina/Cordoba', "yyyy-MM-dd'T'HH:mm:ssXXX");

  var pendientes = [];
  var yaEnRetiros = 0;

  for (var page = 1; page <= 10; page++) {
    var url = 'https://api.tiendanube.com/v1/' + CONFIG.STORE_ID + '/orders'
      + '?payment_status=paid'
      + '&per_page=50'
      + '&page=' + page
      + '&created_at_min=' + encodeURIComponent(desdeStr);

    var resp = UrlFetchApp.fetch(url, { headers: _tnHeaders(), muteHttpExceptions: true });
    if (resp.getResponseCode() !== 200) {
      Logger.log('Error TN API p' + page + ': ' + resp.getResponseCode() + ' — ' + resp.getContentText().slice(0, 200));
      break;
    }
    var orders = JSON.parse(resp.getContentText());
    if (!orders || !orders.length) break;

    orders.forEach(function(o) {
      if (o.status === 'cancelled') return;
      if (yaFueEnviado(o.id)) {
        yaEnRetiros++;
        return;
      }
      var prods = (o.products || []).map(function(p) {
        return p.quantity + 'x ' + (p.name || p.product_id);
      }).join(' | ');
      pendientes.push({
        id:      o.id,
        numero:  o.number,
        nombre:  o.contact_name,
        email:   o.contact_email,
        total:   o.total,
        fecha:   Utilities.formatDate(new Date(o.created_at), 'America/Argentina/Cordoba', 'dd/MM HH:mm'),
        productos: prods
      });
    });

    if (orders.length < 50) break;
  }

  Logger.log('=================================================');
  Logger.log('PEDIDOS PAGADOS (últimas 48h): procesados=' + yaEnRetiros + ' | PENDIENTES=' + pendientes.length);
  Logger.log('=================================================');
  if (pendientes.length === 0) {
    Logger.log('No hay pedidos pendientes de procesar.');
  } else {
    pendientes.forEach(function(p, i) {
      Logger.log((i + 1) + '. #' + p.numero + ' — ' + p.nombre + ' <' + p.email + '>  $' + p.total + '  [' + p.fecha + ']');
      Logger.log('   Productos: ' + p.productos);
    });
  }
  Logger.log('=================================================');
  Logger.log('Para reprocesar: llamá reprocesarPedidosPendientes()');
  return pendientes;
}

// Reprocesa los pedidos identificados por checkPedidosPendientesHoy().
// IMPORTANTE: revisa el log de checkPedidosPendientesHoy antes de correr esto.
function reprocesarPedidosPendientes() {
  var pendientes = checkPedidosPendientesHoy();
  if (!pendientes || pendientes.length === 0) {
    Logger.log('Nada para reprocesar.');
    return;
  }
  Logger.log('Reprocesando ' + pendientes.length + ' pedidos...');
  pendientes.forEach(function(p) {
    try {
      var order = fetchOrder(p.id);
      if (!order || order.payment_status !== 'paid') {
        Logger.log('  Saltando #' + p.numero + ' — estado no es paid o no encontrado');
        return;
      }
      var partes = separarProductos(order);
      if (partes.digitales.length > 0) registrarEnDigitales(order, partes.digitales);
      if (partes.fisicos.length > 0) {
        var ordenFisica = JSON.parse(JSON.stringify(order));
        ordenFisica.products = partes.fisicos;
        procesarPedido(ordenFisica);
        Logger.log('  OK #' + p.numero + ' — ' + p.nombre);
      } else {
        Logger.log('  #' + p.numero + ' — solo digital, registrado en Digitales');
      }
    } catch(err) {
      Logger.log('  ERROR #' + p.numero + ': ' + err);
    }
    Utilities.sleep(1000); // evitar rate limit
  });
  Logger.log('Reprocesamiento terminado.');
}


// ═══════════════════════════════════════════════════════════
//  VENTAS PRESENCIALES QR — Mercado Pago → TiendaNube
// ═══════════════════════════════════════════════════════════

// Devuelve todos los productos Sol de Oro publicados con sus variantes y precios.
function _getSolDeOroProductos() {
  var url  = 'https://api.tiendanube.com/v1/' + CONFIG.STORE_ID + '/products?per_page=200&published=true';
  var resp = UrlFetchApp.fetch(url, { headers: _tnHeaders(), muteHttpExceptions: true });
  if (resp.getResponseCode() !== 200) { Logger.log('_getSolDeOroProductos error: ' + resp.getContentText()); return []; }
  var products = JSON.parse(resp.getContentText());
  return products
    .filter(function(p) {
      var brand = typeof p.brand === 'string' ? p.brand.toLowerCase() : '';
      var nombre = typeof p.name === 'object' ? (p.name.es || '') : (p.name || '');
      return brand.indexOf('sol de papel') >= 0
        || (p.variants || []).some(function(v) { return String(v.sku || '').indexOf('SOL_DE_PAPEL_') === 0; });
    })
    .map(function(p) {
      var nombre = typeof p.name === 'object' ? (p.name.es || Object.values(p.name)[0] || '') : (p.name || '');
      var imagen = (p.images && p.images.length > 0) ? p.images[0].src : '';
      var variantes = (p.variants || [])
        .filter(function(v) { return v.visible !== false; })
        .map(function(v) {
          var vNom = '';
          if (v.values && v.values.length > 0) {
            vNom = v.values.map(function(x) { return typeof x === 'object' ? (x.es || Object.values(x)[0]) : x; }).join(' / ');
          }
          var imgSrc = (v.image && v.image.src) ? v.image.src : '';
          if (!imgSrc) {
            (p.images || []).some(function(img) {
              if (img.variant_ids && img.variant_ids.indexOf(v.id) >= 0) { imgSrc = img.src; return true; }
            });
          }
          return { id: v.id, sku: v.sku || '', nombre: vNom || nombre, precio: parseFloat(v.price || 0), imagen: imgSrc };
        });
      return { id: p.id, nombre: nombre, imagen: imagen, variantes: variantes };
    });
}

// Crea una preferencia de pago en MP para una variante específica.
// Retorna { ok, init_point, nombre, precio } o { ok: false, error }.
function _crearMPPreferencia(varianteId, productoId, token) {
  token = token || CONFIG.MP_ACCESS_TOKEN;
  if (!token) return { ok: false, error: 'MP_ACCESS_TOKEN no configurado en Script Properties' };

  var url  = 'https://api.tiendanube.com/v1/' + CONFIG.STORE_ID + '/products/' + productoId;
  var resp = UrlFetchApp.fetch(url, { headers: _tnHeaders(), muteHttpExceptions: true });
  if (resp.getResponseCode() !== 200) return { ok: false, error: 'Producto no encontrado en TN' };
  var producto = JSON.parse(resp.getContentText());

  var variante = null;
  (producto.variants || []).forEach(function(v) { if (String(v.id) === String(varianteId)) variante = v; });
  if (!variante) return { ok: false, error: 'Variante no encontrada' };

  var prodNombre = typeof producto.name === 'object' ? (producto.name.es || Object.values(producto.name)[0] || '') : (producto.name || '');
  var varNombre  = '';
  if (variante.values && variante.values.length > 0) {
    varNombre = variante.values.map(function(x) { return typeof x === 'object' ? (x.es || Object.values(x)[0]) : x; }).join(' / ');
  }
  var titulo = prodNombre + (varNombre ? ' (' + varNombre + ')' : '');
  var precio  = parseFloat(variante.price || 0);

  var pref = {
    items: [{ title: titulo, quantity: 1, unit_price: precio, currency_id: 'ARS' }],
    external_reference: varianteId + '|' + productoId,
    notification_url: CONFIG.GAS_URL,
    back_urls: {
      success: CONFIG.VENTA_PRESENCIAL_URL + '?status=ok&prod=' + encodeURIComponent(titulo),
      failure: CONFIG.VENTA_PRESENCIAL_URL + '?status=error',
      pending: CONFIG.VENTA_PRESENCIAL_URL + '?status=pending'
    },
    auto_return: 'approved',
    payment_methods: { installments: 1 }
  };

  var mpResp = UrlFetchApp.fetch('https://api.mercadopago.com/checkout/preferences', {
    method: 'post',
    headers: { 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' },
    payload: JSON.stringify(pref),
    muteHttpExceptions: true
  });
  if (mpResp.getResponseCode() !== 201) {
    Logger.log('_crearMPPreferencia error ' + mpResp.getResponseCode() + ': ' + mpResp.getContentText());
    return { ok: false, error: 'Error MP ' + mpResp.getResponseCode() };
  }
  var prefData  = JSON.parse(mpResp.getContentText());
  var esTest    = String(token).indexOf('TEST-') === 0;
  var urlPago   = esTest ? prefData.sandbox_init_point : prefData.init_point;
  return { ok: true, init_point: urlPago, nombre: titulo, precio: precio };
}

// Recibe el ID de un pago de MP aprobado, crea la orden en TN y envía mail.
function _handleMPWebhook(paymentId) {
  var token = CONFIG.MP_ACCESS_TOKEN;
  if (!token) { Logger.log('_handleMPWebhook: sin MP_ACCESS_TOKEN'); return; }

  var resp = UrlFetchApp.fetch('https://api.mercadopago.com/v1/payments/' + paymentId, {
    headers: { 'Authorization': 'Bearer ' + token },
    muteHttpExceptions: true
  });
  if (resp.getResponseCode() !== 200) { Logger.log('_handleMPWebhook: error fetching payment ' + paymentId); return; }
  var pago = JSON.parse(resp.getContentText());

  if (pago.status !== 'approved') { Logger.log('_handleMPWebhook: pago ' + paymentId + ' estado=' + pago.status); return; }

  var extRef   = String(pago.external_reference || '');
  var parts    = extRef.split('|');
  var varId    = parts[0];
  var prodId   = parts[1] || '';
  if (!varId) { Logger.log('_handleMPWebhook: sin external_reference'); return; }

  var payer    = pago.payer || {};
  var email    = payer.email || '';
  var nombre   = ((payer.first_name || '') + ' ' + (payer.last_name || '')).trim() || email || 'Comprador presencial';
  var precio   = parseFloat(pago.transaction_amount || 0);
  var titulo   = '';
  if (pago.additional_info && pago.additional_info.items && pago.additional_info.items[0]) {
    titulo = pago.additional_info.items[0].title || '';
  }

  var res = _crearOrdenTNPresencial(varId, prodId, precio, titulo, nombre, email);
  Logger.log('_handleMPWebhook: pago ' + paymentId + ' → TN orden ' + (res.ordenNumero || res.error || '?'));

  if (email) _enviarMailPresencial(email, nombre.split(' ')[0] || nombre, titulo, precio);
}

// Crea una orden pagada en TiendaNube para una venta presencial.
function _crearOrdenTNPresencial(varId, prodId, precio, titulo, nombre, email) {
  var body = {
    products: [{ variant_id: parseInt(varId), quantity: 1, price: String(precio), name: { es: titulo || 'Venta presencial' } }],
    contact_name:  nombre || 'Comprador presencial',
    contact_email: email  || 'ventas-presenciales@tiendadientedeleon',
    payment_status: 'paid',
    payment_details: { method: 'mercadopago' },
    note: 'Venta presencial via QR — Mercado Pago'
  };
  var url  = 'https://api.tiendanube.com/v1/' + CONFIG.STORE_ID + '/orders';
  var resp = UrlFetchApp.fetch(url, {
    method: 'post', headers: _tnHeaders(),
    payload: JSON.stringify(body), muteHttpExceptions: true
  });
  var code = resp.getResponseCode();
  if (code !== 201 && code !== 200) {
    Logger.log('_crearOrdenTNPresencial error ' + code + ': ' + resp.getContentText());
    return { ok: false, error: 'TN API ' + code };
  }
  var orden = JSON.parse(resp.getContentText());
  return { ok: true, ordenId: orden.id, ordenNumero: orden.number };
}

// Mail de agradecimiento al comprador presencial.
function _enviarMailPresencial(email, nombre, producto, precio) {
  try {
    var html = '<!DOCTYPE html><html><head><meta charset="UTF-8"></head><body style="font-family:sans-serif;color:#333;max-width:520px;margin:auto;padding:24px 16px">'
      + '<div style="text-align:center;margin-bottom:24px"><img src="' + LOGO_B64 + '" style="max-width:160px"></div>'
      + '<p>Hola, ' + nombre + '!</p>'
      + '<p>Gracias por tu compra de <strong>' + producto + '</strong>'
      + (precio ? ' ($​' + Math.round(precio).toLocaleString('es-AR') + ')' : '') + '.</p>'
      + '<p>Tu compra es un aporte directo a la comunidad educativa de la Escuela Dandelion Waldorf. Gracias por acompañarnos.</p>'
      + '<p style="color:#555">El equipo de Diente de León (Comisión de Recursos)</p>'
      + '<hr style="border:none;border-top:1px solid #eee;margin:24px 0">'
      + '<p style="font-size:11px;color:#aaa;text-align:center">Tienda Diente de León — Escuela Dandelion Waldorf, Córdoba</p>'
      + '</body></html>';
    GmailApp.sendEmail(email, 'Gracias por tu compra en la Tienda Diente de León',
      'Hola ' + nombre + '! Gracias por tu compra de ' + producto + ' en la Tienda Diente de León. Comisión de Recursos, Escuela Dandelion Waldorf.',
      { htmlBody: html, name: 'El equipo de Diente de León (Comisión de Recursos)' }
    );
  } catch(err) { Logger.log('_enviarMailPresencial error: ' + err); }
}

// Debug: loguea brand y primer SKU de cada producto publicado para identificar el filtro correcto.
function debugProductosBrands() {
  var url  = 'https://api.tiendanube.com/v1/' + CONFIG.STORE_ID + '/products?per_page=200&published=true';
  var resp = UrlFetchApp.fetch(url, { headers: _tnHeaders(), muteHttpExceptions: true });
  var prods = JSON.parse(resp.getContentText());
  prods.forEach(function(p) {
    var nombre = typeof p.name === 'object' ? (p.name.es || '') : (p.name || '');
    var brand  = p.brand || '(sin brand)';
    var sku    = (p.variants && p.variants[0]) ? (p.variants[0].sku || '(sin sku)') : '(sin variantes)';
    Logger.log('brand="' + brand + '" | nombre="' + nombre + '" | sku0="' + sku + '"');
  });
}

// Test: lista productos Sol de Oro y crea una preferencia de prueba con MP_ACCESS_TOKEN_TEST.
function testGetSolDeOroProductos() {
  var tokenTest = _P.getProperty('MP_ACCESS_TOKEN_TEST');
  var prods = _getSolDeOroProductos();
  Logger.log('Sol de Oro — ' + prods.length + ' producto(s):');
  prods.forEach(function(p) {
    Logger.log('  PRODUCTO ' + p.id + ': ' + p.nombre);
    p.variantes.forEach(function(v) {
      Logger.log('    variante ' + v.id + ': ' + v.nombre + ' — $' + v.precio + ' [' + v.sku + ']');
    });
  });
  if (!tokenTest) { Logger.log('AVISO: no hay MP_ACCESS_TOKEN_TEST, no se prueba creación de preferencia.'); return; }
  if (prods.length === 0 || prods[0].variantes.length === 0) { Logger.log('Sin variantes para probar.'); return; }
  var primera = prods[0];
  var variante = primera.variantes[0];
  Logger.log('\nProbando preferencia MP (TEST) para: ' + variante.nombre + ' $' + variante.precio);
  var res = _crearMPPreferencia(String(variante.id), String(primera.id), tokenTest);
  Logger.log('Resultado: ' + JSON.stringify(res));
  if (res.ok) Logger.log('Sandbox URL: ' + res.sandbox_init_point);
}

// Uso único — Calandrì nov-2026: baja 10% costo y aplica precio promo = precio × 0.9
function actualizarCalandri() {
  var SKUS = [
    'PROPOLEO_CALANDRI_AMBAY_180G',
    'PROPOLEO_CALANDRI_ARANDANOS_180G',
    'PROPOLEO_CALANDRI_TRADICIONAL_180G',
    'ARROPE_CALANDRI_CHANAR_500G',
    'ARROPE_CALANDRI_TUNA_500G',
    'ARROPE_CALANDRI_ALGARROBA_500G'
  ];
  var pendientes = SKUS.slice();
  var page = 1;
  while (pendientes.length > 0 && page <= 20) {
    var url  = 'https://api.tiendanube.com/v1/' + CONFIG.STORE_ID + '/products?per_page=200&page=' + page;
    var resp = UrlFetchApp.fetch(url, { headers: _tnHeaders(), muteHttpExceptions: true });
    if (resp.getResponseCode() !== 200) { Logger.log('Error al listar productos: ' + resp.getContentText()); break; }
    var productos = JSON.parse(resp.getContentText());
    if (!productos.length) break;
    productos.forEach(function(prod) {
      (prod.variants || []).forEach(function(v) {
        var idx = pendientes.indexOf(v.sku);
        if (idx === -1) return;
        pendientes.splice(idx, 1);
        var costoActual  = parseFloat(v.cost  || 0);
        var precioActual = parseFloat(v.price || 0);
        var costoNuevo   = Math.round(costoActual  * 0.9);
        var promoNuevo   = Math.round(precioActual * 0.9);
        Logger.log(v.sku + ' — costo: ' + costoActual + ' → ' + costoNuevo + ' | precio: ' + precioActual + ' | promo: ' + promoNuevo);
        var urlV = 'https://api.tiendanube.com/v1/' + CONFIG.STORE_ID + '/products/' + prod.id + '/variants/' + v.id;
        var body = { cost: costoNuevo, promotional_price: promoNuevo };
        var r = UrlFetchApp.fetch(urlV, {
          method: 'put',
          headers: _tnHeaders(),
          payload: JSON.stringify(body),
          muteHttpExceptions: true
        });
        Logger.log('  → ' + r.getResponseCode() + (r.getResponseCode() !== 200 ? ' ' + r.getContentText() : ' OK'));
      });
    });
    page++;
  }
  if (pendientes.length) Logger.log('SKU no encontrados: ' + pendientes.join(', '));
  else Logger.log('Todos los SKU actualizados.');
}
