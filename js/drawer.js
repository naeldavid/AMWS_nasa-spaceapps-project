// Developed with AI coding assistance; see README, Use of AI
/* Presenter drawer state is derived from the body class after each transition. */
(function (A) {
  'use strict';
  A.presenterDrawer = {
    init: function () {
      var drawer = document.querySelector('#presenterDrawer');
      var toggles = Array.prototype.slice.call(document.querySelectorAll('[data-drawer="toggle"]'));
      var controls = Array.prototype.slice.call(document.querySelectorAll('[data-drawer]'));

      function sync() {
        var open = document.body.classList.contains('drawer-open');
        if (drawer) {
          drawer.setAttribute('aria-hidden', String(!open));
          drawer.inert = !open;
        }
        toggles.forEach(function (toggle) { toggle.setAttribute('aria-expanded', String(open)); });
        return open;
      }

      function setOpen(open) {
        document.body.classList.toggle('drawer-open', !!open);
        var isOpen = sync();
        if (!isOpen && drawer && drawer.contains(document.activeElement) && toggles[0]) toggles[0].focus();
        return isOpen;
      }

      controls.forEach(function (control) {
        control.addEventListener('click', function () {
          var open = control.dataset.drawer === 'toggle'
            ? !document.body.classList.contains('drawer-open')
            : control.dataset.drawer === 'open';
          setOpen(open);
        });
      });
      document.addEventListener('keydown', function (event) {
        if (event.key === 'Escape') setOpen(false);
      });
      setOpen(document.body.classList.contains('drawer-open'));
      return { sync: sync, setOpen: setOpen };
    }
  };
})(window.AMWS);
