/* Generuje test/mock.html z index.html, doklejajac atrape Premiere.
   Uruchom po kazdej zmianie index.html:  node test/make-mock.js */
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');

let s = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
s = s.replace('<script src="js/cep.js"></script>',
              '<script src="./mock-lib.js"></script>\n  <script src="./mock-premiere.js"></script>\n  <script src="../js/cep.js"></script>');
s = s.replace('src="LOGO.png"', 'src="../LOGO.png"');
s = s.replace(/href="css\//g, 'href="../css/').replace(/src="js\//g, 'src="../js/')
     .replace(/src="assets\//g, 'src="../assets/');
s = s.replace('<title>PR Toolkit</title>', '<title>PR Toolkit (mock)</title>');
s = s.replace('</body>', '  <script src="./drag-probe.js"></script>\n</body>');

fs.writeFileSync(path.join(__dirname, 'mock.html'), s);
console.log('test/mock.html zbudowany z index.html');
