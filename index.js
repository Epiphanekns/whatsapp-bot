const { default: makeWASocket, useMultiFileAuthState, DisconnectReason } = require('@whiskeysockets/baileys')
const qrcode = require('qrcode-terminal')
const pino = require('pino')
const fs = require('fs')

let isConnected = false

async function startBot() {
    const { state, saveCreds } = await useMultiFileAuthState('auth_info')
    const sock = makeWASocket({ auth: state, logger: pino({ level: 'silent' }) })

    sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update
        if (qr) { qrcode.generate(qr, { small: true }); console.log('Scanne le QR !') }
        if (connection === 'close') {
            isConnected = false
            const code = lastDisconnect?.error?.output?.statusCode
            if (code !== DisconnectReason.loggedOut) setTimeout(() => startBot(), 5000)
        }
        if (connection === 'open' && !isConnected) {
            isConnected = true
            console.log('Bot connecte !')
        }
    })

    sock.ev.on('creds.update', saveCreds)

    sock.ev.on('messages.upsert', async ({ messages }) => {
        const msg = messages[0]
        if (!msg.message) return
        const from = msg.key.remoteJid
        const isGroup = from.endsWith('@g.us')
        const text = msg.message.conversation || msg.message.extendedTextMessage?.text || msg.message.imageMessage?.caption || ''
          console.log('Texte recu:', text)

        if (isGroup) {
            if (text.startsWith('!kick')) {
                const mentioned = msg.message.extendedTextMessage?.contextInfo?.mentionedJid
                if (mentioned?.length > 0) {
                    await sock.groupParticipantsUpdate(from, mentioned, 'remove')
                    await sock.sendMessage(from, { text: 'Membre retire.' })
                }
            }
            if (text.startsWith('!add')) {
                const number = text.split(' ')[1] + '@s.whatsapp.net'
                await sock.groupParticipantsUpdate(from, [number], 'add')
                await sock.sendMessage(from, { text: 'Membre ajoute.' })
            }
            if (text.startsWith('!promote')) {
                const mentioned = msg.message.extendedTextMessage?.contextInfo?.mentionedJid
                if (mentioned?.length > 0) {
                    await sock.groupParticipantsUpdate(from, mentioned, 'promote')
                    await sock.sendMessage(from, { text: 'Promu admin.' })
                }
            }
            if (text.startsWith('!demote')) {
                const mentioned = msg.message.extendedTextMessage?.contextInfo?.mentionedJid
                if (mentioned?.length > 0) {
                    await sock.groupParticipantsUpdate(from, mentioned, 'demote')
                    await sock.sendMessage(from, { text: 'Retrograde.' })
                }
            }
            if (text === '!info') {
                const g = await sock.groupMetadata(from)
                await sock.sendMessage(from, { text: `Groupe: ${g.subject}\nMembres: ${g.participants.length}\nDescription: ${g.desc || 'Aucune'}` })
            }
        }

        const viewOnce = msg.message?.viewOnceMessage?.message || msg.message?.viewOnceMessageV2?.message
        if (viewOnce) {
            const imageMsg = viewOnce.imageMessage
            const videoMsg = viewOnce.videoMessage
            if (imageMsg) {
                const buffer = await sock.downloadMediaMessage(msg)
                fs.writeFileSync(`saved_${Date.now()}.jpg`, buffer)
                await sock.sendMessage(sock.user.id, { image: buffer, caption: 'Photo vue unique interceptee' })
            }
            if (videoMsg) {
                const buffer = await sock.downloadMediaMessage(msg)
                fs.writeFileSync(`saved_${Date.now()}.mp4`, buffer)
            }
        }
    })

    sock.ev.on('group-participants.update', async ({ id, participants, action }) => {
        if (action === 'add') {
            for (const p of participants) {
                const num = typeof p === 'string' ? p.split('@')[0] : p
await sock.sendMessage(id, { text: `Bienvenue @${num} !`, mentions: [typeof p === 'string' ? p : `${p}@s.whatsapp.net`] })
            }
        }
    })
}

startBot()