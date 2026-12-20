// Подключается только в процессе сборки скриншотов. Страница приложения остаётся без тестового режима.
(async () => {
  const scenario = location.pathname.slice(1);
  const one = sel => document.querySelector(sel);
  function check(ok, reason) { if (!ok) throw Error(reason); }
  async function until(pred, msg) {
    for(let i=0;i<100;i++){
      if(pred())return;
      await new Promise(done=>setTimeout(done,15));
    }
    throw Error(msg);
  }
  // Отчёт поступает на временный тестовый сервер. Скриншот сохраняет сам браузер.
  const originalFetch = window.fetch.bind(window);
  const report = msg => originalFetch('/capture-result',{method:'POST',body:msg});
  const text='Защитить практику 8';
  try {
    await until(()=>!one('#new').disabled, 'Не загружен список');
    const empty=()=>document.querySelectorAll('.empty').length===3;
    const visible=element=>!!element?.getClientRects().length;
    if(scenario==='07-board'){
      check(document.querySelectorAll('.card').length===7, 'Нет демонстрационных карточек');
      one('#search').value='производные';
      one('#search').dispatchEvent(new Event('input'));
      check(document.querySelectorAll('.card').length===1,'Ошибка поиска');
      one('#reset').click();
      check(document.querySelectorAll('.card').length===7,'Не сброшен фильтр');
    } else {
      check(empty()&&visible(one('.empty')), 'Ожидались три пустые колонки');
      if(scenario!=='01-empty'){
        const open=()=>one('#new').click();
        open();
        check(visible(one('#dialog')), 'Диалог не открыт');
        one('#cancel').click();
        check(!visible(one('#dialog')), 'Отмена не закрыла диалог');
        open();
        const title=one('#title'),subject=one('#subject'),save=one('#save'),form=one('#form');
        const feedback=()=>one('#feedback').innerText;
        check(document.activeElement===title,'Нет фокуса на названии');
        save.click();
        check(feedback().includes('Введите название'),'Пропущено пустое название');
        title.value='Я';
        save.click();
        check(feedback().includes('3 символа'),'Пропущено короткое название');
        title.value=text;
        save.click();
        check(feedback().includes('Введите предмет'),'Пропущен предмет');
        one('#cancel').click();
        open();
        for(const [field,value] of [[title,text],[subject,'Инструменты ИИ']]){
          field.value=value;
          field.dispatchEvent(new Event('input',{bubbles:true}));
        }
        const mobile=scenario==='06-mobile';
        if(mobile){
          check(innerWidth<=540 && document.documentElement.scrollWidth<=innerWidth,'Не помещается форма на узком экране');
          check(save.getBoundingClientRect().right<=innerWidth,'Не видна кнопка');
        } else if(scenario!=='02-input'){
          const mocked=['03-loading','04-error'].includes(scenario);
          let sends=0;
          window.fetch=(url,opt={})=>{
            if(opt.method==='POST'){
              sends++;
              if(scenario==='03-loading')return new Promise(()=>{});
              if(scenario==='04-error')return Promise.resolve(new Response(JSON.stringify({error:'Сервис временно недоступен.'}),{status:503}));
            }
            return originalFetch(url,opt);
          };
          save.click();
          save.click();
          form.requestSubmit();
          check(sends===1 && save.disabled,'Повторная отправка во время запроса');
          if(scenario==='03-loading'){
            check(feedback().includes('Сохраняем'),'Нет признака ожидания');
          } else if(scenario==='04-error'){
            await until(()=>!save.disabled,'Нет возможности повторить запрос');
            check(feedback().includes('Не удалось сохранить')&&title.value===text&&visible(form),'Ошибка или данные не показаны');
          } else if(!mocked) {
            await until(()=>visible(one('.todo .card')), 'Не появилась новая карточка');
            check(one('.name').innerText===text && !visible(one('#dialog')),'Неверный результат создания');
            const data=await (await originalFetch('/api/tasks')).json();
            check(data.tasks.length===1&&data.tasks[0].title===text,'Запись не найдена в SQLite');
          }
        }
      }
    }
    await report('PASS '+scenario);
  } catch(err) {await report('FAIL '+scenario+' '+err.message);}
})();
