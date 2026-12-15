(() => {
  const links = document.querySelectorAll('.ah-page-languages a');
  const paths = [...links].map(link=>link.pathname);
  function syncLanguages() {
    const hash = location.hash;
    const target = hash && document.getElementById(hash.slice(1));
    links.forEach((link,i)=>{link.href = paths[i]+(target ? hash : '');});
  }
  window.addEventListener('hashchange',syncLanguages);
  syncLanguages();
})();