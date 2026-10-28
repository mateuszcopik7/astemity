/* Generuje test/mock.html z index.html, doklejajac atrape Premiere.
   Uruchom po kazdej zmianie index.html:  node test/make-mock.js */
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');

let s = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
s = s.replace('<script src="js/cep.js"></script>',
              '<script src="./mock-lib.js"></script>\n  <script src="./mock-premiere.js"></script>\n  <script src="../js/cep.js"></script>');
s = s.split('src="LOGO.png"').join('src="../LOGO.png"');   // logo w menu i na blokadzie konta
s = s.replace(/href="css\//g, 'href="../css/').replace(/src="js\//g, 'src="../js/')
     .replace(/src="assets\//g, 'src="../assets/');
s = s.replace('<title>Astemity</title>', '<title>Astemity (mock)</title>');
s = s.replace('</body>', '  <script src="./drag-probe.js"></script>\n</body>');

fs.writeFileSync(path.join(__dirname, 'mock.html'), s);
console.log('test/mock.html zbudowany z index.html');
