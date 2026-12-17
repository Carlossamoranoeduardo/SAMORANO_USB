
const express = require("express");
const multer = require("multer");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;

// Localmente usa SERVIDOR/dados.
// No Render, configurar DATA_DIR=/var/data
const PASTA_DADOS = process.env.DATA_DIR ||
    path.join(__dirname, "dados");

const PASTA_CAPAS = path.join(PASTA_DADOS, "capas");
const ARQUIVO_FILMES = path.join(PASTA_DADOS, "filmes.json");

fs.mkdirSync(PASTA_CAPAS, { recursive: true });

if (!fs.existsSync(ARQUIVO_FILMES)) {
    fs.writeFileSync(ARQUIVO_FILMES, "[]", "utf8");
}

app.use(express.json());
app.use("/capas", express.static(PASTA_CAPAS));

function lerFilmes() {
    return JSON.parse(fs.readFileSync(ARQUIVO_FILMES, "utf8"));
}

function salvarFilmes(filmes) {
    const temporario = ARQUIVO_FILMES + ".tmp";
    fs.writeFileSync(temporario, JSON.stringify(filmes, null, 2), "utf8");
    fs.renameSync(temporario, ARQUIVO_FILMES);
}

const armazenamento = multer.diskStorage({
    destination: (req, file, cb) => cb(null, PASTA_CAPAS),
    filename: (req, file, cb) => {
        const extensoes = {
            "image/jpeg": ".jpg",
            "image/png": ".png",
            "image/webp": ".webp",
            "image/gif": ".gif"
        };

        cb(null, crypto.randomUUID() + extensoes[file.mimetype]);
    }
});

const upload = multer({
    storage: armazenamento,
    limits: { fileSize: 10 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        const permitidos = [
            "image/jpeg",
            "image/png",
            "image/webp",
            "image/gif"
        ];

        if (!permitidos.includes(file.mimetype)) {
            return cb(new Error("Use uma capa JPG, PNG, WEBP ou GIF."));
        }

        cb(null, true);
    }
});

app.get("/", (req, res) => {
    res.send("SAMORANO_USB - Servidor funcionando.");
});

app.get("/api/status", (req, res) => {
    res.json({
        sistema: "SAMORANO_USB",
        status: "online",
        armazenamento: PASTA_DADOS
    });
});

app.post("/api/filmes", upload.single("capa"), (req, res) => {
    try {
        const nome = (req.body.nome || "").trim();
        const magnet = (req.body.magnet || "").trim();

        if (!nome || !magnet || !req.file) {
            if (req.file) fs.unlinkSync(req.file.path);
            return res.status(400).json({
                erro: "Informe nome, magnet e capa."
            });
        }

        if (!magnet.startsWith("magnet:?")) {
            fs.unlinkSync(req.file.path);
            return res.status(400).json({
                erro: "Link magnet inválido."
            });
        }

        const filmes = lerFilmes();
        const hash = crypto.createHash("sha256")
            .update(magnet)
            .digest("hex");

        const duplicado = filmes.find(f => f.hash === hash);

        if (duplicado) {
            fs.unlinkSync(req.file.path);
            return res.status(409).json({
                erro: "Este link magnet já foi cadastrado.",
                id: duplicado.id
            });
        }

        const filme = {
            id: crypto.randomUUID(),
            nome,
            magnet,
            capa: "/capas/" + req.file.filename,
            hash,
            importado: false,
            criadoEm: new Date().toISOString()
        };

        filmes.push(filme);
        salvarFilmes(filmes);

        return res.status(201).json({
            mensagem: "Filme enviado com sucesso.",
            filme
        });

    } catch (erro) {
        if (req.file && fs.existsSync(req.file.path)) {
            fs.unlinkSync(req.file.path);
        }

        return res.status(500).json({ erro: erro.message });
    }
});

app.get("/api/filmes", (req, res) => {
    try {
        const filmes = lerFilmes();

        if (req.query.novos === "true") {
            return res.json(filmes.filter(f => !f.importado));
        }

        return res.json(filmes);
    } catch (erro) {
        return res.status(500).json({ erro: erro.message });
    }
});

app.post("/api/filmes/:id/importado", (req, res) => {
    try {
        const filmes = lerFilmes();
        const filme = filmes.find(f => f.id === req.params.id);

        if (!filme) {
            return res.status(404).json({
                erro: "Filme não encontrado."
            });
        }

        filme.importado = true;
        salvarFilmes(filmes);

        return res.json({
            mensagem: "Filme marcado como importado."
        });
    } catch (erro) {
        return res.status(500).json({ erro: erro.message });
    }
});

app.use((erro, req, res, next) => {
    res.status(400).json({
        erro: erro.message || "Erro na solicitação."
    });
});

app.listen(PORT, "0.0.0.0", () => {
    console.log("SAMORANO_USB iniciado na porta " + PORT);
    console.log("Armazenamento: " + PASTA_DADOS);
});
