// v2026-12-18 — encuesta familias: motivaciones, productos, envíos a domicilio
// Sheet: https://docs.google.com/spreadsheets/d/1FhY3XZmUi4PR-L-VfSQ1MRqxkCLR2vs_ZjjMEGI9sw0/edit
// HTML publicado en: https://escuela-dandelion.github.io/Comision-Recursos/encuesta-familias.html
// Deployment: script bound a la planilla (Extensiones > Apps Script desde la sheet)

const SHEET_NAME = 'Respuestas';
const IDS = ['q1','q2','q3','q4','q5','q6','q7','q8','q9a','q9b','q10','q11','q12','q13','q14','q15','q16','q17'];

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
    if(!sheet){sheet=ss.insertSheet(SHEET_NAME);sheet.appendRow(['Fecha y hora',...IDS]);sheet.setFrozenRows(1);}
    const clean=v=>{let s=String(v==null?'':v).slice(0,2000);return /^[=+@\-\t\r]/.test(s)?"'"+s:s;};
    sheet.appendRow([new Date(),...IDS.map(id=>clean(data[id]))]);
    return {ok:true};
  }finally{lock.releaseLock();}
}
