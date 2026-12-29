// Мост приложения виден всем фреймам, поэтому он отвечает только по ключу.
// Ключ выдаётся один раз и только странице приложения; фреймы предпросмотра его не получают.
(function(){
  var g=window.OCG;if(!g)return;
  var c=null;try{c=JSON.parse(g.claim()||'null')}catch(e){}
  if(!c)return;
  var oc={};
  c.methods.forEach(function(n){
    oc[n]=function(){
      var r=JSON.parse(g.run(c.key,n,JSON.stringify([].slice.call(arguments)))||'{}');
      if(r&&r.error)throw new Error(String(r.error));
      return r&&r.v;
    };
  });
  window.OC=oc;
})();
