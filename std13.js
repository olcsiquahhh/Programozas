/* 
   Bootstrap5  (https://www.w3schools.com/bootstrap5/) ; 
   mysql tábla megjelenítése; katt eseményre rekord megjelenítése; popup ablakban rekord módosítás 
   SQL tokenizer
*/

const util    = require('util');
const express = require('express');
const session = require('express-session');
const path    = require('path');
const app     = express();
const port    = 3000;
//var session_data;                   // login user adatai
//app.use(session({ key:'user_sid', secret:'nagyontitkossütemény', ... }))  // régi példa
app.use(express.json());
app.use(express.urlencoded({ extended: true }));


var DB  = require('./datamodule_mysql.js');

app.use(session({
  key: 'user_sid',
  secret: 'nagyontitkossütemény',
  resave: false,
  saveUninitialized: false,
  cookie: {
    maxAge: 60 * 60 * 1000, // 1 óra
    httpOnly: true
  }
}));


function normalizeRole(role) {
  role = (role || "").trim();
  if (role === "Bosses") return "Boss";
  return role;
}

function getRole(req) {
  return normalizeRole(req.session?.CSOPORT);
}

const ROLE_LEVEL = { Students: 1, Teachers: 2, Boss: 3 };

// melyik oldalhoz minimum milyen szint kell
const PAGE_MIN_ROLE = {
  "/index.html": "Students",
  "/sajat.html": "Students",
  "/b.html": "Students",
  "/a.html": "Teachers",
  "/rfid.html": "Teachers",
};

function canAccessPage(role, path) {
  const need = PAGE_MIN_ROLE[path];
  if (!need) return false; // ha nincs a listában: tiltás
  return (ROLE_LEVEL[role] || 0) >= ROLE_LEVEL[need];
}

const PAGE_ACCESS = {
  Students: new Set(["/index.html", "/sajat.html", "/b.html"]),
  Teachers: new Set(["/index.html", "/sajat.html", "/b.html", "/a.html", "/rfid.html"]),
  Boss: null // mindent tud
};

function guardHtmlByRole(req, res, next) {
  if (!req.path.endsWith(".html")) return next();

  if (req.path === "/login.html") return next();

  if (!req.session || !req.session.ID_USER) {
    return res.redirect("/login.html");
  }

  const role = getRole(req);
if (role === "Boss") return next();

if (!canAccessPage(role, req.path)) {
  return res.status(403).send("Nincs jogosultságod ehhez az oldalhoz!");
}

next();
}





function authMiddleware(req, res, next) {
  if (req.session && req.session.ID_USER) {
    return next();
  }

  // API hívás → JSON hibát adunk
  if (req.path.startsWith("/api")) {
    return res.status(401).json({ error: "Nincs bejelentkezve" });
  }

  // HTML oldal → redirect
  return res.redirect("/login.html");
}


// Publikus statikus fájlok
app.use('/image', express.static(path.join(__dirname, 'public/image')));
app.use('/style.css', express.static(path.join(__dirname, 'public/style.css')));
app.use('/common_studio13.js', express.static(path.join(__dirname, 'public/common_studio13.js')));

app.use((req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
});

const PUBLIC_HTML = ['/login.html'];

app.use((req, res, next) => {
  if (
    req.path.endsWith('.html') &&
    !PUBLIC_HTML.includes(req.path)
  ) {
    return authMiddleware(req, res, next);
  }
  next();
});


// statikus fájlok (css, js, képek, login.html stb.)
app.use(guardHtmlByRole);
app.use(express.static(path.join(__dirname, 'public')));



app.post('/login', (req, res) => {

  const user = req.body.user || '';
  const psw  = req.body.psw  || '';

  if (!user || !psw) {
    return res.status(400).json({ count: 0, error: 'Hiányzó adatok' });
  } 

  const sql = `
    SELECT ID_USER, NEV, CSOPORT, EMAIL, OM
    FROM users
    WHERE (EMAIL = ? OR NEV = ?)
      AND PASSWORD = MD5(?)
    LIMIT 1
  `;

  DB.query(
    sql,
    [user, user, psw],             
    (json_data, error) => {

    const data = JSON.parse(json_data);

    if (data.count === 1) {
      req.session.ID_USER = data.rows[0].ID_USER;
      req.session.NEV     = data.rows[0].NEV;
      req.session.EMAIL  = data.rows[0].EMAIL;
      req.session.CSOPORT = (data.rows[0].CSOPORT || "").trim();
      req.session.OM     = data.rows[0].OM;
      req.session.MOST   = Date.now();
    }

    res.json(data);
  });
});

// ---- Session lekérdezés (megvan-e a bejelentkezett user?) ----
app.get('/session', (req, res) => {
  const session_data = req.session;

  if (session_data && session_data.ID_USER) {
    res.json({
      bejelentkezett: true,
      user: {
        NEV:   session_data.NEV,
        EMAIL: session_data.EMAIL,
        CSOPORT: session_data.CSOPORT || 'n/a',
        OM:    session_data.OM
      }
    });
  } else {
    res.json({ bejelentkezett: false });
  }
});

// ---- Kezdőoldal: ha be van jelentkezve, mehet az indexre, különben login ----
app.get('/', (req, res) => {
  if (req.session && req.session.ID_USER) {
    return res.redirect('/index');
  } else {
    return res.redirect('/login.html');
  }
});

app.get("/api/me", (req, res) => {
  if (!req.session?.ID_USER) return res.status(401).json({ error: "not logged in" });
  res.json({
    id: req.session.ID_USER,
    role: normalizeRole(req.session.CSOPORT)
  });
});




app.get('/index', authMiddleware, (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});


// JSON body-khoz:
app.use(express.json());

app.post('/logout', (req, res) => {
  req.session.destroy(err => {
    if (err) {
      return res.status(500).json('Hiba a kijelentkezés során.');
    }
    res.json('Sikeres kijelentkezés.');
  });
});


app.post('/asd', authMiddleware, (req, res) => {
  const sql = `
    SELECT OM, NEV, EMAIL, CSOPORT
    FROM users
  `;

  DB.query(sql, [], (json_data, error) => {
    if (error) {
      console.error(error);
      return res.status(500).json({ error: 'Adatbázis hiba' });
    }

    try {
      const data = JSON.parse(json_data);
      res.json(data);
    } catch (e) {
      res.status(500).json({ error: 'Hibás JSON válasz' });
    }
  });
});



app.get("/api/tanarok", authMiddleware, (req, res) => {
  const sql = `
    SELECT ID_USER AS id, NEV AS nev
    FROM users
    WHERE CSOPORT = 'Teachers'
    ORDER BY NEV
  `;

  DB.query(sql, [], (json_data, error) => {
    if (error) {
      console.error("DB HIBA:", error);
      return res.status(500).json({ error: "DB hiba" });
    }

    try {
      const data = JSON.parse(json_data);
      res.json(data); // { count, rows }
    } catch (e) {
      console.error("JSON parse hiba:", e);
      res.status(500).json({ error: "Hibás JSON válasz" });
    }
  });
});



app.get("/api/rfid", authMiddleware, (req, res) => {
  const kod = (req.query.kod || "").trim();
  if (!kod) return res.status(400).json({ error: "Hiányzó kod paraméter" });

  const sql = `
    SELECT ID_USER, NEV, EMAIL, OM
    FROM users
    WHERE RFID = ?
    LIMIT 1
  `;

  DB.query(sql, [kod], (json_data, error) => {
    if (error) return res.status(500).json({ error: "DB hiba" });

    const data = JSON.parse(json_data);
    if (!data.rows || data.rows.length === 0) {
      return res.status(404).json({ error: "Nincs ilyen RFID" });
    }

    res.json(data.rows[0]);
  });
});






/* --- mysql pool technikával, json formátumban visszaküldi a kliensnek az adathalmazt: restapi ----*/
function Send_to_JSON (req, res, sql) {
  
}

app.listen(port, function () { 
  console.log(`std13 app listening at http://localhost:${port}`); 
});

