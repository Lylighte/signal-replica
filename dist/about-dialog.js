const FOCUSABLE_SELECTOR='a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

function isVisibleFocusable(element){
  if(!element||typeof element.focus!=='function'||element.disabled||element.hidden)return false;
  if(typeof element.getAttribute==='function'&&element.getAttribute('aria-hidden')==='true')return false;
  if(typeof element.closest==='function'&&element.closest('[hidden],[inert]'))return false;
  if(typeof globalThis.getComputedStyle==='function'&&element.nodeType===1){
    const style=globalThis.getComputedStyle(element);
    if(style.display==='none'||style.visibility==='hidden')return false;
  }
  return true;
}

export function getFocusableElements(container){
  if(!container||typeof container.querySelectorAll!=='function')return [];
  return [...container.querySelectorAll(FOCUSABLE_SELECTOR)].filter(isVisibleFocusable);
}

function canFocus(element,documentRef){
  if(!element||typeof element.focus!=='function')return false;
  if(typeof documentRef?.contains==='function'&&element.nodeType===1){
    return documentRef.contains(element);
  }
  return true;
}

export function initAboutDialog({dialog,trigger,closeButtons=[],body=null,documentRef=globalThis.document}={}){
  if(!dialog||!trigger)throw new Error('缺少关于弹窗或触发按钮。');
  const buttons=closeButtons.filter(Boolean);
  let returnFocus=null,startedInside=false,finalizingClose=false;

  const isOpen=()=>Boolean(dialog.open);

  const finalizeClose=()=>{
    if(finalizingClose)return;
    finalizingClose=true;
    try{
      trigger.setAttribute('aria-expanded','false');
      const target=canFocus(returnFocus,documentRef)?returnFocus:trigger;
      returnFocus=null;
      if(typeof target?.focus==='function')target.focus({preventScroll:true});
    }finally{
      finalizingClose=false;
    }
  };

  const open=()=>{
    if(isOpen())return;
    const active=documentRef?.activeElement;
    returnFocus=canFocus(active,documentRef)?active:trigger;
    if(typeof dialog.showModal==='function')dialog.showModal();
    else if(typeof dialog.show==='function')dialog.show();
    else dialog.open=true;
    trigger.setAttribute('aria-expanded','true');
    if(body&&typeof body.scrollTop==='number')body.scrollTop=0;
    const firstClose=buttons[0];
    if(typeof firstClose?.focus==='function')firstClose.focus({preventScroll:true});
  };

  const close=()=>{
    if(!isOpen()){
      trigger.setAttribute('aria-expanded','false');
      return;
    }
    if(typeof dialog.close==='function')dialog.close();
    else dialog.open=false;
    finalizeClose();
  };

  const onTriggerClick=()=>open();
  const onCloseClick=()=>close();
  const onCancel=event=>{event.preventDefault();close();};
  const onClose=()=>finalizeClose();
  const onPointerDown=event=>{startedInside=event.target!==dialog;};
  const onDialogClick=event=>{
    const shouldClose=event.target===dialog&&!startedInside;
    startedInside=false;
    if(shouldClose)close();
  };
  const onDialogKeydown=event=>{
    if(event.key!=='Tab'||!isOpen())return;
    const focusables=getFocusableElements(dialog);
    if(!focusables.length)return;
    const first=focusables[0],last=focusables[focusables.length-1];
    const active=documentRef?.activeElement;
    const index=focusables.indexOf(active);
    if(event.shiftKey){
      if(index<=0){
        event.preventDefault();
        last.focus({preventScroll:true});
      }
    }else if(index===focusables.length-1||index===-1){
      event.preventDefault();
      first.focus({preventScroll:true});
    }
  };
  const onDocumentKeydown=event=>{
    if(event.key==='Escape'&&isOpen()){
      event.preventDefault();
      close();
    }
  };

  trigger.addEventListener('click',onTriggerClick);
  for(const button of buttons)button.addEventListener('click',onCloseClick);
  dialog.addEventListener('cancel',onCancel);
  dialog.addEventListener('close',onClose);
  dialog.addEventListener('pointerdown',onPointerDown);
  dialog.addEventListener('click',onDialogClick);
  dialog.addEventListener('keydown',onDialogKeydown);
  documentRef?.addEventListener('keydown',onDocumentKeydown);

  const dispose=()=>{
    trigger.removeEventListener('click',onTriggerClick);
    for(const button of buttons)button.removeEventListener('click',onCloseClick);
    dialog.removeEventListener('cancel',onCancel);
    dialog.removeEventListener('close',onClose);
    dialog.removeEventListener('pointerdown',onPointerDown);
    dialog.removeEventListener('click',onDialogClick);
    dialog.removeEventListener('keydown',onDialogKeydown);
    documentRef?.removeEventListener('keydown',onDocumentKeydown);
  };

  return {open,close,isOpen,dispose};
}
