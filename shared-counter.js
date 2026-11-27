(() => {
  const status=$('counter-status'), nextButton=$('next'), download=$('download');
  // Keep a real download link after issuance: browsers may block an automatic
  // download after the asynchronous counter request loses user activation.
  const savedLink=document.createElement('a');
  savedLink.textContent='Сохранить готовый JPG';
  savedLink.hidden=true;
  savedLink.style.cssText='display:block;margin-top:12px';
  savedLink.style.display='none';
  download.parentNode.parentNode.insertBefore(savedLink, download.parentNode.nextSibling);
  const copyButton=document.createElement('button');
  copyButton.type='button';
  copyButton.className='btn-primary';
  copyButton.textContent='Скачать текущий макет JPG';
  copyButton.hidden=true;
  savedLink.parentNode.insertBefore(copyButton,savedLink);
  let copyNumber='';
  let savedUrl=null;
  function prepareJpg(){
    const data=cv.toDataURL('image/jpeg',0.95);
    if(!data.startsWith('data:image/jpeg;base64,')) throw new Error('Не удалось подготовить JPG. Повторите скачивание.');
    const bytes=Uint8Array.from(atob(data.split(',')[1]), char=>char.charCodeAt(0));
    return new Blob([bytes],{type:'image/jpeg'});
  }
  const endpoint=window.APRELL_COUNTER_URL;
  let busy=false, manual=false, reservation=null, pending=null, revision=0;
  let blockedNumber='';
  const message=text=>{status.textContent=text;};
  function controls(){
    copyButton.hidden=!copyNumber||copyNumber!==elNum.value.trim();
    copyButton.disabled=busy||!imgReady||!!pending;
    $('design-picker').disabled=busy||!!pending;
    elNum.disabled=busy||!!pending;
    nextButton.disabled=busy||(!!pending&&pending.body.action!=='next');
    download.disabled=busy||!imgReady||elNum.value.trim()===blockedNumber||!/^\d{4,9}$/.test(elNum.value.trim())||(!!pending&&pending.body.action!=='issue');
  }
  async function api(body){
    const response=await fetch(endpoint+'/counter',{
      method:body?'POST':'GET',cache:'no-store',headers:body?{'Content-Type':'application/json'}:{},
      body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(20000)
    });
    const data=await response.json();
    if(!response.ok){const error=new Error(data.error||'Не удалось проверить номер.');error.status=response.status;throw error;}
    if(!/^\d{4,9}$/.test(data.last||'')) throw new Error('Некорректный ответ хранилища.');
    return data;
  }
  function failure(error){
    message(error.name==='TimeoutError'||error instanceof TypeError
      ? 'Нет связи с хранилищем. Повторите нажатие той же кнопки — новый номер не будет создан повторно.'
      : error.message);
  }
  async function refresh(){
    if(busy||pending||document.hidden)return;
    const started=revision;
    try{
      const data=await api();
      if(started!==revision||busy||pending)return;
      lastNum=data.last;
      if(!manual&&!reservation){
        elNum.value=data.next||'';draw();
        message('Номер для новой карты: '+elNum.value+'. При скачивании проверим и отметим его как выпущенный.');
      }
    }catch(error){failure(error);}
    controls();
  }
  async function run(action){
    if(busy)return;
    const number=elNum.value.trim();
    if(action==='issue'&&(!imgReady||!/^\d{4,9}$/.test(number)))return;
    // Prepare the exact card before marking it issued; rendering failures use no number.
    try{
      if(!pending){
        if(action==='issue')draw();
        pending={body:{action,requestId:crypto.randomUUID(),...(action==='issue'?{number,manual,reservationId:reservation?.number===number?reservation.id:null}:{})},
          jpg:action==='issue'?prepareJpg():null};
      }
      if(pending.body.action!==action)return;
      busy=true;revision++;controls();
      message(action==='issue'?'Проверяем номер и отмечаем сертификат как выпущенный…':'Выбираем свободный номер…');
      const data=await api(pending.body);
      if(!/^\d{4,9}$/.test(data.number||'')||(action==='issue'&&data.issued!==true)) throw new Error('Хранилище не подтвердило выпуск. Повторите скачивание.');
      lastNum=data.last;
      if(action==='next'){
        elNum.value=data.number; manual=false;reservation={number:data.number,id:data.reservationId};pending=null;draw();
        message('Выбран свободный номер '+data.number+'. Он будет выпущен при скачивании JPG.');
      }else{
        const url=URL.createObjectURL(pending.jpg);
        if(savedUrl) URL.revokeObjectURL(savedUrl);
        savedUrl=url;
        savedLink.download='APRELL_сертификат_'+data.number+'.jpg';
        savedLink.href=url;
        savedLink.textContent='Сохранить JPG сертификата '+data.number;
        savedLink.hidden=false;
        savedLink.style.display='block';
        pending=null;reservation=null;manual=false;elNum.value='';draw();
        message('Сертификат '+data.number+' готов. Если загрузка не началась, нажмите «Сохранить JPG сертификата '+data.number+'». Поздравление заполнять необязательно.');
        savedLink.click();
      }
    }catch(error){
      // Keep the same request and image if the response was lost, so retry is safe.
      if(error.status===409&&action==='issue')blockedNumber=number;
      if(error.status&&error.status<500)pending=null;
      if(error.status===409&&action==='issue'&&(/^Сертификат \d+ уже выпущен\./.test(error.message)||/^Номер \d+ уже есть в таблице\./.test(error.message))){
        copyNumber=number;
        savedLink.hidden=true;savedLink.style.display='none';
        message('Номер '+number+' уже выпущен. Нажмите «Скачать текущий макет JPG», чтобы сохранить изображение с указанными датой и суммой без повторного выпуска.');
      }else{failure(error);}
    }finally{busy=false;revision++;controls();}
  }
  elNum.addEventListener('input',()=>{
    manual=true;blockedNumber='';revision++;controls();
    message(/^\d{4,9}$/.test(elNum.value.trim())
      ? 'Ручной номер не меняет общий счётчик. Перед скачиванием проверим, свободен ли он.'
      : 'Укажите от 4 до 9 цифр номера.');
  });
  copyButton.addEventListener('click',()=>{
    if(busy||pending||!imgReady||copyNumber!==elNum.value.trim())return;
    try{
      draw();
      const url=URL.createObjectURL(prepareJpg());
      if(savedUrl)URL.revokeObjectURL(savedUrl);
      savedUrl=url;
      savedLink.href=url;
      savedLink.download='APRELL_сертификат_'+copyNumber+'.jpg';
      savedLink.textContent='Сохранить JPG сертификата '+copyNumber;
      savedLink.hidden=false;savedLink.style.display='block';
      message('Макет '+copyNumber+' готов. Повторный выпуск не выполнялся; счётчик не изменён.');
      savedLink.click();
    }catch(error){failure(error);}
  });
  nextButton.addEventListener('click',()=>run('next'));
  download.addEventListener('click',()=>run('issue'));
  img.addEventListener('load',controls);
  document.addEventListener('aprell-design-state',controls);
  window.addEventListener('focus',refresh);
  document.addEventListener('visibilitychange',refresh);
  setInterval(refresh,15000);
  message('Проверяем свободный номер…');controls();refresh();
})();

