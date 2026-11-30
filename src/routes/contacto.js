// Formulario de contacto de "Sobre nosotros" (abierto también a invitados)
const express = require('express');
const db = require('../db/database');
const { validarContacto } = require('../lib/validacion');
const { crearLimitador } = require('../lib/limitador');

// Antispam: 5 mensajes por IP y hora
const limiteContacto = crearLimitador({ ventanaMs: 60 * 60 * 1000, max: 5, mensaje: 'Has enviado varios mensajes seguidos. Inténtalo de nuevo más tarde.' });

const router = express.Router();

// POST /api/contacto
router.post('/contacto', limiteContacto, (req, res) => {
  const d = validarContacto(req.body);
  db.prepare('INSERT INTO contactos (nombre, email, mensaje, creado_en) VALUES (?,?,?,?)').run(d.nombre, d.email, d.mensaje, Date.now());
  res.status(201).json({ ok: true, mensaje: '¡Gracias! Hemos recibido tu mensaje y te responderemos pronto.' });
});

module.exports = router;
