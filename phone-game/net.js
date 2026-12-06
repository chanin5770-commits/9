/* Shared connection settings for the TV page and the phone page.
   Phones talk straight to the TV browser over WebRTC (PeerJS). The free PeerJS
   cloud server is only used to introduce them; no game data is stored there.
   Add ?broker=local to the address to use a local PeerJS server (testing). */
window.NET=(function(){
  var q=new URLSearchParams(location.search);
  var local=q.get('broker')==='local';
  return {
    q:q,
    local:local,
    prefix:'lbbt-fam-v1-',
    opt:local?{host:location.hostname,port:9000,path:'/peerjs',secure:false,debug:1}:{debug:1},
    extra:local?'&broker=local':''
  };
})();
