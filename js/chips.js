/* Wspolny podswietlacz zaznaczonego chipa - jeden element, ktory sprezyna
   przesuwa miedzy kafelkami. Chipy w siatce maja rowne rozmiary, wiec
   animujemy wylacznie transform: to jedyna wlasciwosc, ktorej przegladarka
   nie musi przeliczac na CPU. */
(function (root) {
  'use strict';

  var REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');

  function ChipHighlight(container) {
    var self = this;
    this.el = document.createElement('span');
    this.el.className = 'hl';
    this.current = null;
    this.attach(container);

    this.spring = new Spring({
      response: 0.34, damping: 1.0, value: [0, 0],
      precision: 0.05,                     // pozycja w px - ponizej 1/20 piksela nikt nie widzi
      onUpdate: function (p) {
        self.el.style.transform = 'translate3d(' + p[0] + 'px,' + p[1] + 'px,0)';
      }
    });

    window.addEventListener('resize', function () { self.refresh(); });
  }

  /* Lista chipow bywa przebudowywana od zera (innerHTML = ''), co usuwa
     takze podswietlacz. Zamiast tworzyc nowa instancje - a z nia nowy
     nasluch resize - wkladamy ten sam element z powrotem. */
  ChipHighlight.prototype.attach = function (container) {
    this.box = container;
    container.appendChild(this.el);
    this.current = null;
    this.el.style.opacity = '0';
  };

  ChipHighlight.prototype._rect = function (chip) {
    var a = chip.getBoundingClientRect(), b = this.box.getBoundingClientRect();
    return { x: a.left - b.left, y: a.top - b.top, w: a.width, h: a.height };
  };

  ChipHighlight.prototype.moveTo = function (chip) {
    if (!chip) { this.current = null; this.el.style.opacity = '0'; this.spring.stop(); return; }

    var r = this._rect(chip);
    this.el.style.width = r.w + 'px';
    this.el.style.height = r.h + 'px';

    var first = !this.current;
    this.current = chip;
    this.el.style.opacity = '1';

    // Pierwsze pojawienie sie nie przejezdza przez pol panelu - ustawiamy na miejscu.
    if (first || (REDUCED && REDUCED.matches)) this.spring.set([r.x, r.y]);
    else this.spring.to([r.x, r.y]);
  };

  // Po zmianie ukladu (resize, przebudowa listy) pozycja musi byc przeliczona.
  ChipHighlight.prototype.refresh = function () {
    if (!this.current || !this.current.isConnected) { this.moveTo(null); return; }
    var r = this._rect(this.current);
    this.el.style.width = r.w + 'px';
    this.el.style.height = r.h + 'px';
    this.spring.set([r.x, r.y]);
  };

  root.ChipHighlight = ChipHighlight;
})(this);
