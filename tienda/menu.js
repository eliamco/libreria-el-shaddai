(function(){var b=document.getElementById('botonMenuMovil'),m=document.getElementById('menuLinks');if(!b||!m)return;
function c(){m.classList.remove('abierto');document.body.classList.remove('menuMovilAbierto');b.innerHTML='☰'}
b.addEventListener('click',function(e){e.stopPropagation();var o=m.classList.toggle('abierto');document.body.classList.toggle('menuMovilAbierto',o);b.innerHTML=o?'✕':'☰'});
m.addEventListener('click',function(e){e.stopPropagation();if(e.target.closest('a'))c()});
document.addEventListener('click',function(e){if(!e.target.closest('.menuCategorias'))c()});
window.addEventListener('resize',function(){if(innerWidth>600)c()})})();
