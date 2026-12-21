// v2026-12-18b — encuesta familias: headers con títulos de pregunta en Sheet
// Sheet: https://docs.google.com/spreadsheets/d/1FhY3XZmUi4PR-L-VfSQ1MRqxkCLR2vs_ZjjMEGI9sw0/edit
// HTML publicado en: https://escuela-dandelion.github.io/Comision-Recursos/encuesta-familias.html
// Deployment: script bound a la planilla (Extensiones > Apps Script desde la sheet)

const SHEET_NAME = 'Respuestas';
const IDS = ['q1','q2','q3','q4','q5','q6','q7','q8','q9a','q9b','q10','q11','q12','q13a','q13b','q14','q15','q16','q17','q18','q19'];
const LABELS = [
  '¿Qué te motiva a comprar en la tienda?',
  '¿Qué te impide comprar más?',
  '¿Los productos te resultan útiles?',
  '¿Por qué no comprás algunos productos?',
  '¿Cómo percibís nuestros precios?',
  '¿Te gustaría más variedad de productos?',
  '¿Qué productos/marcas te gustaría encontrar?',
  '¿Compraste para familiares o amigos externos?',
  '¿Qué dificultades tuviste al comprar para otros?',
  '¿Por qué no compraste para familiares/amigos?',
  '¿Conocés personas interesadas en la tienda?',
  '¿El envío a domicilio facilitaría que nos compren?',
  '¿Qué valorarían más esas personas?',
  '¿En qué situaciones usarías el envío vos? (para vos)',
  '¿El envío le agregaría valor a externos? (para otros)',
  '¿Cuánto pagarías por envío a domicilio?',
  '¿Qué harías si el envío fuera $8.000 con mínimo $45.000?',
  '¿Qué cambiarías de los productos o categorías de la tienda?',
  'Correo para piloto de envíos (opcional)',
  '¿Qué tan fácil es el proceso de compra? (1-10)',
  '¿Qué cambiarías de la experiencia de compra?',
];

function doGet(e){
  const action = e && e.parameter && e.parameter.action;
  if(action === 'saveEncuesta'){
    try{
      const data = JSON.parse(e.parameter.d);
      saveResponse(data);
      return ContentService.createTextOutput(JSON.stringify({ok:true})).setMimeType(ContentService.MimeType.JSON);
    }catch(err){
      return ContentService.createTextOutput(JSON.stringify({ok:false,error:err.message})).setMimeType(ContentService.MimeType.JSON);
    }
  }
  return ContentService.createTextOutput(JSON.stringify({ok:false,error:'action no reconocida'})).setMimeType(ContentService.MimeType.JSON);
}

function saveResponse(data){
  if(!data || !data.q8) throw new Error('Falta la respuesta a la pregunta 8.');
  const lock=LockService.getScriptLock();lock.waitLock(30000);
  try{
    const ss=SpreadsheetApp.getActiveSpreadsheet();
    let sheet=ss.getSheetByName(SHEET_NAME);
    if(!sheet){sheet=ss.insertSheet(SHEET_NAME);sheet.appendRow(['Fecha y hora',...LABELS]);sheet.setFrozenRows(1);}
    const clean=v=>{let s=String(v==null?'':v).slice(0,2000);return /^[=+@\-\t\r]/.test(s)?"'"+s:s;};
    sheet.appendRow([new Date(),...IDS.map(id=>clean(data[id]))]);
    return {ok:true};
  }finally{lock.releaseLock();}
}
