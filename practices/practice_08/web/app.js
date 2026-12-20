'use strict';
const byId = id => document.getElementById(id);
const states = {todo:'К выполнению',doing:'В работе',done:'Готово'};
const colors = {'Математика':0,'Английский':1,'Дизайн':2,'Базы данных':3,'ИИ-инструменты':4};
const board = byId('board'), notice = byId('notice'), filter = byId('filter'), search = byId('search');
const dialog = $('#dialog').removeAttr('hidden').dialog({
  autoOpen:false, modal:true, resizable:false, draggable:false, width:480,
  closeText:'Закрыть', beforeClose:()=>!saving, open:()=>byId('title').focus()
});
let tasks = [], editing = null, saving = false;
const fields = ['title','subject','due','status'];
$('#new,#reset,#save,#cancel,#retry').button();
$('#progress').progressbar({value:0});
byId('today').textContent = new Date().toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'});
const localDay = d => [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
function el(tag,cls,text) {
  const e = document.createElement(tag); e.className=cls;
  if(text!==undefined)e.textContent=text;
  return e;
}
function dateLabel(due) {
  if(!due)return 'Без срока';
  const now=new Date();
  if(due===localDay(now))return 'Сегодня';
  now.setDate(now.getDate()+1);
  if(due===localDay(now))return 'Завтра';
  return new Date(due+'T12:00').toLocaleDateString('ru-RU',{day:'numeric',month:'short',...(Number(due.slice(0,4))!==new Date().getFullYear()?{year:'numeric'}:{})});
}
function card(t) {
  const button=el('button','card'), top=el('span','cardtop'), foot=el('span','foot');
  const hue=Object.hasOwn(colors,t.subject)?colors[t.subject]:t.subject.codePointAt(0)%5;
  top.append(el('span','subject s'+hue,t.subject),el('span','ref','#'+String(t.id).padStart(3,'0')));
  const late=t.due && t.status!=='done' && t.due<localDay(new Date());
  const time=el('span',late?'urgent':'');
  time.append(document.querySelector('.date svg').cloneNode(true),document.createTextNode((late?'Просрочено · ':'')+dateLabel(t.due)));
  foot.append(time,el('span','',t.status==='done'?'✓ Готово':'Изменить'));
  button.append(top,el('span','name',t.title),foot);
  button.addEventListener('click',()=>openTask(t)); return button;
}
function render() {
  const q=search.value.trim().toLocaleLowerCase('ru');
  const list=tasks.filter(t=>(!filter.value||t.subject===filter.value)&&t.title.toLocaleLowerCase('ru').includes(q));
  byId('reset').hidden=!(q||filter.value);
  const complete=list.filter(t=>t.status==='done').length;
  byId('amount').textContent='Выполнено '+complete+' из '+list.length;
  $('#progress').progressbar('value',list.length?100*complete/list.length:0);
  board.replaceChildren();
  for(const [key,label] of Object.entries(states)) {
    const col=el('section','column '+key), head=el('div','colhead'), heading=el('h2','',label);
    heading.id='heading-'+key; col.setAttribute('aria-labelledby',heading.id);
    const items=list.filter(t=>t.status===key);
    head.append(el('span','dot'),heading,el('span','count',items.length));
    col.append(head,...items.map(card));
    if(!items.length)col.append(el('p','empty',tasks.length&&(q||filter.value)?'Нет совпадений':'Здесь пока нет задач'));
    board.append(col);
  }
}
function update(){
  const subjects=[...new Set(tasks.map(t=>t.subject))].sort((a,b)=>a.localeCompare(b,'ru'));
  filter.replaceChildren(new Option('Все предметы',''),...subjects.map(x=>new Option(x,x)));
  byId('subjects').replaceChildren(...subjects.map(x=>new Option(x,x)));
  search.value='';render();
}
function openTask(t) {
  editing=t?.id??null;
  for(const k of fields)byId(k).value=t?.[k]??(k==='status'?'todo':'');
  byId('feedback').textContent='';
  $('#save').button('option','label',editing?'Сохранить':'Создать задачу');
  dialog.dialog('option','title',editing?'Изменить задачу':'Новая задача').dialog('open');
}
async function request(url, options={}) {
  const response=await fetch(url,{...options,signal:AbortSignal.timeout(20000)});
  const payload=await response.json();
  if(!response.ok)throw new Error(payload.error||'Сервис недоступен.');
  return payload;
}
async function load(){
  $('#new').button('disable');byId('retry').hidden=true;notice.textContent='Загружаем задачи…';
  try{
    const data=await request('/api/tasks');
    if(!Array.isArray(data.tasks))throw new Error('Неверный ответ сервера.');
    tasks=data.tasks;update();notice.textContent='';
    $('#new').button('enable');
  }catch{
    notice.textContent='Не удалось загрузить задачи. Проверьте соединение.';
    byId('retry').hidden=false;
  }
}
function lock(on){
  saving=on;
  for(const k of fields)byId(k).disabled=on;
  $('#save,#cancel').button(on?'disable':'enable');
  byId('feedback').classList.toggle('busy',on);
  byId('form').setAttribute('aria-busy',String(on));
}
byId('form').addEventListener('submit',async event=>{
  event.preventDefault();
  if(saving)return;
  const f=byId('feedback');
  const t=Object.fromEntries(fields.map(k=>[k,byId(k).value.trim()]));
  function invalid(k,msg){f.textContent=msg;byId(k).focus();}
  if(!t.title)return invalid('title','Введите название задачи.');
  if([...t.title].length<3)return invalid('title','В названии нужно хотя бы 3 символа.');
  if(!t.subject)return invalid('subject','Введите предмет.');
  if([...t.subject].length<2)return invalid('subject','В названии предмета нужно хотя бы 2 символа.');
  if(!byId('due').validity.valid)return invalid('due','Исправьте дату.');
  lock(true);f.textContent='Сохраняем задачу…';
  let saved;
  try {
    const res=await request('/api/tasks'+(editing?'/'+editing:''),{
      method:editing?'PUT':'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(t)
    });
    if(!res.task?.id||!Object.hasOwn(states,res.task.status))throw new Error('Проверьте ответ сервера.');
    saved=res.task;
  }catch(err){
    f.textContent='Не удалось сохранить. '+(err instanceof TypeError||err.name==='TimeoutError'?'Проверьте соединение.':err.message)+' Повторите попытку.';
    return;
  }finally{lock(false);if(!saved)byId('save').focus();}
  tasks=editing?tasks.map(x=>x.id===editing?saved:x):[saved,...tasks];
  dialog.dialog('close');update();
  notice.textContent=editing?'Изменения сохранены.':'Задача создана.';
  const matching=Array.from(board.querySelectorAll('button')).find(b=>b.querySelector('.ref').textContent==='#'+String(saved.id).padStart(3,'0'));
  matching?.focus();
});
byId('new').onclick=()=>openTask();
byId('cancel').onclick=()=>dialog.dialog('close');
byId('retry').onclick=load;
function changeFilter(){notice.textContent='';render();}
search.oninput=filter.onchange=changeFilter;
byId('reset').onclick=()=>{filter.value='';search.value='';changeFilter();search.focus();};
window.addEventListener('resize',()=>dialog.dialog('option','width',Math.min(480,innerWidth-24)));
window.dispatchEvent(new Event('resize'));
load();
