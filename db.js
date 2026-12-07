const path = require('path');
const sqlite3 = require('sqlite3').verbose();
const fichier = path.join(__dirname, 'uac_score.db');
const db = new sqlite3.Database(fichier);

function exec(sql) {
    return new Promise((resolve, reject) => {
        db.exec(sql, (err) => err ? reject(err) : resolve());
    });
}

function run(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.run(sql, params, function (err) {
            if (err) return reject(err);
            resolve({
                id: this.lastID, 
                changes: this.changes
            })
        });
    });
}

function get(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.get(sql, params, (err, ligne) => {
            if (err) return reject(err);
            resolve(ligne);
        });
    });
}

function all(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.all(sql, params, (err, lignes) => {
            if (err) return reject(err);
            resolve(lignes);
        });
    });
}

async function initialiser(){
    await run('PRAGMA foreign_keys = ON');
    await run(
        `CREATE TABLE IF NOT EXISTS equipes(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nom TEXT NOT NULL UNIQUE,
            sigle TEXT NOT NULL UNIQUE,
            couleur TEXT NOT NULL DEFAULT '#1d4e89'
        )`
    );

    await run(
        `CREATE TABLE IF NOT EXISTS matchs(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            equipe_dom INTEGER NOT NULL REFERENCES equipes(id),
            equipe_ext INTEGER NOT NULL REFERENCES equipes(id),
            score_dom INTEGER NOT NULL DEFAULT 0,
            score_ext INTEGER NOT NULL DEFAULT 0,
            statut TEXT NOT NULL DEFAULT 'A_VENIR',
            lieu TEXT,
            date_prevue TEXT,
            debut_periode INTEGER,
            minute_base INTEGER NOT NULL DEFAULT 0
        )`
    );

    await run(
        `CREATE TABLE IF NOT EXISTS evenements(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            match_id INTEGER NOT NULL REFERENCES matchs(id) ON DELETE CASCADE,
            type TEXT NOT NULL,
            equipe_id INTEGER REFERENCES equipes(id),
            joueur TEXT,
            minute INTEGER NOT NULL,
            cree_le TEXT NOT NULL
        )`
    );

    // Les événements automatiques (coup d'envoi, mi-temps, fin) n'ont pas
    // d'équipe ni de joueur. Adapte les bases créées avec l'ancien schéma.
    const colonnesEvenements = await all('PRAGMA table_info(evenements)');
    const equipeId = colonnesEvenements.find((colonne) => colonne.name === 'equipe_id');
    const joueur = colonnesEvenements.find((colonne) => colonne.name === 'joueur');
    if (equipeId?.notnull || joueur?.notnull) {
        await run('PRAGMA foreign_keys = OFF');
        try {
            await exec(`
                BEGIN TRANSACTION;
                CREATE TABLE evenements_nouveau (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    match_id INTEGER NOT NULL REFERENCES matchs(id) ON DELETE CASCADE,
                    type TEXT NOT NULL,
                    equipe_id INTEGER REFERENCES equipes(id),
                    joueur TEXT,
                    minute INTEGER NOT NULL,
                    cree_le TEXT NOT NULL
                );
                INSERT INTO evenements_nouveau (id, match_id, type, equipe_id, joueur, minute, cree_le)
                    SELECT id, match_id, type, equipe_id, joueur, minute, cree_le FROM evenements;
                DROP TABLE evenements;
                ALTER TABLE evenements_nouveau RENAME TO evenements;
                COMMIT;
            `);
        } catch (err) {
            try { await exec('ROLLBACK'); } catch (_) {}
            throw err;
        } finally {
            await run('PRAGMA foreign_keys = ON');
        }
    }

    const nb = await get('SELECT COUNT(*) AS n FROM equipes');
    if (nb.n === 0) {
        const equipes = [
            ["PREPA", "PREPA", "#1d6589"],
            ["L1 GEOT", "L1GEOT", "#8e1b1b"],
            ["L1 PHILO", "L1PHILO", "#1b7a3e"],
            ["L1 IAGE", "L1IAGE", "#6b3fa0"],
        ];
        for (const [nom, sigle, couleur] of equipes) {
            await run('INSERT INTO equipes (nom, sigle, couleur) VALUES (?, ?, ?)', [nom, sigle, couleur]);
        }
        console.log("Equipes d'exemple ajoutées");
    }
}

module.exports = {db, run, get, all, initialiser};
