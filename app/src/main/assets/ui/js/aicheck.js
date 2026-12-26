// Понятные сообщения об ошибках моделей. Сами модели проверяет сервер (Hub), телефон их не прозванивает.
(()=>{
const O=window.OCM,h=O.h,S=O.S;
O.hidden=new Set();                                   // служебные сессии «OCM: …» из старых версий не показываем

/* Понятная причина вместо «Service Unavailable» и «timeout». */
O.humanError=raw=>{
  const m=String((raw&&raw.message)||raw||'').replace(/^(service unavailable|too many requests|forbidden|unauthorized|payment required|not found|bad gateway|gateway timeout|internal server error)\s*:\s*/i,'').trim();
  const ru=/[а-яё]/i.test(m);
  const pick=(title,fallback)=>({title,detail:ru?m:fallback});
  if(/все ключи|overload|unavailable|не отвечает|\b50\d\b/i.test(m))return pick(O.tr('The provider is not answering','Провайдер не отвечает'),O.tr('Wait a little or choose another model','Подождите или выберите другую модель'));
  if(/quota|квот|usage.?limit|insufficient|credit|payment|\b402\b/i.test(m))return pick(O.tr('Quota used up','Квота исчерпана'),O.tr('Choose another model','Выберите другую модель'));
  if(/rate.?limit|too many|\b429\b|лимит/i.test(m))return pick(O.tr('Too many requests','Лимит запросов'),O.tr('Wait a little or choose another model','Подождите или выберите другую модель'));
  if(/api.?key|unauthori|forbidden|\b40[13]\b|ключ/i.test(m))return pick(O.tr('The key was rejected','Ключ не принят'),O.tr('Choose another model','Выберите другую модель'));
  if(/timeout|timed out|не ответил|network|econn|socket|unable to connect|fetch failed/i.test(m))return pick(O.tr('No connection to the model','Нет связи с моделью'),O.tr('Check the internet connection','Проверьте интернет'));
  return{title:O.tr('The model is not answering','Модель не отвечает'),detail:m.slice(0,140)||O.tr('Choose another model','Выберите другую модель')};
};
})();
