// Api By Johan Dev
// Code By Johan Dev
// قناة المطور: https://whatsapp.com/channel/0029Vb7EzH0LY6dERNgelG3b
// Manhwa search and dl - تحميل فصول المانهوا

import axios from 'axios';
import pkg from '@whiskeysockets/baileys'
import fs from 'fs'
import path from 'path'
import { tmpdir } from 'os'
import PDFDocument from 'pdfkit'

const { prepareWAMessageMedia, generateWAMessageFromContent } = pkg

const API = 'https://johan-vex-apis.vercel.app/api/search/manhwa';

const sessions = new Map()
const TMP_DIR = path.join(tmpdir(), 'manhwa')
try { fs.mkdirSync(TMP_DIR, { recursive: true }) } catch {}

async function sendInteractive(conn, chatId, quoted, title, sections, buttonTitle, footer = '⎔━═━ ╃━╷〘📚〙╵━╄ ━═━⎔') {
    const btn = {
        name: 'single_select',
        buttonParamsJson: JSON.stringify({ title: buttonTitle || '📋 اختر', sections })
    }

    const img = await prepareWAMessageMedia(
        { image: { url: 'https://files.catbox.moe/9iytzn.jpg' } },
        { upload: conn.waUploadToServer }
    )

    const msg = generateWAMessageFromContent(chatId, {
        viewOnceMessage: {
            message: {
                interactiveMessage: {
                    header: { hasMediaAttachment: true, ...img },
                    body: { text: title },
                    footer: { text: footer },
                    nativeFlowMessage: { buttons: [btn] }
                }
            }
        }
    }, { userJid: conn.user.jid, quoted })

    return conn.relayMessage(chatId, msg.message, { messageId: msg.key.id })
}

function makeSearchButtons(results, query) {
    return {
        title: `🔍 *نتائج البحث عن:* "${query}"\n📦 *${results.length} نتيجة*\n\n👇 اختر المانهوا من القائمة`,
        sections: [{
            title: `🔍 نتائج: ${query}`,
            rows: results.slice(0, 10).map((r, i) => ({
                header: `📚 ${i + 1}`,
                title: r.title.slice(0, 40),
                description: `📖 ${r.chapters || 0} فصل`,
                id: `.manhwa_info ${i}`
            }))
        }],
        buttonTitle: '📚 اختر المانهوا'
    }
}

function makeChapterButtons(chapters, title) {
    // عرض جميع الفصول بدون حد
    const sections = []
    const chunkSize = 10

    for (let i = 0; i < chapters.length; i += chunkSize) {
        const chunk = chapters.slice(i, i + chunkSize)
        sections.push({
            title: `📑 ${chunk[0].number || chunk[0].numVal}–${chunk[chunk.length - 1].number || chunk[chunk.length - 1].numVal}`,
            rows: chunk.map((ch, j) => ({
                header: `📖 ${ch.number || ch.numVal}`,
                title: `الفصل ${ch.number || ch.numVal}`,
                description: '📥 تحميل PDF',
                id: `.manhwa_download ${ch.url}`
            }))
        })
    }

    return {
        title: `📚 *${title}*\n📦 ${chapters.length} فصل\n\n👇 اختر الفصل للتحميل`,
        sections,
        buttonTitle: '📥 اختر الفصل'
    }
}

async function getChapterImages(chapterUrl) {
    const res = await axios.get(API + '?chapter_url=' + encodeURIComponent(chapterUrl), { timeout: 60000 })
    if (!res.data.success) {
        throw new Error(res.data.error || 'فشل جلب صور الفصل')
    }
    return res.data.pages || []
}

async function downloadImage(url) {
    const res = await axios.get(url, {
        responseType: 'arraybuffer',
        timeout: 30000
    })
    if (res.data && res.data.length > 1000) {
        return Buffer.from(res.data)
    }
    throw new Error('فشل تحميل الصورة')
}

async function createPDF(imageUrls, outputPath) {
    return new Promise(async (resolve, reject) => {
        try {
            const doc = new PDFDocument({ autoFirstPage: false, margin: 0 })
            const stream = fs.createWriteStream(outputPath)
            
            let pageCount = 0

            doc.pipe(stream)

            for (let i = 0; i < imageUrls.length; i++) {
                try {
                    const imgBuffer = await downloadImage(imageUrls[i])
                    const img = doc.openImage(imgBuffer)
                    
                    doc.addPage({ size: [img.width || 595, img.height || 842], margin: 0 })
                    doc.image(img, 0, 0, { width: img.width || 595, height: img.height || 842 })
                    pageCount++
                } catch (e) {
                    console.error(`فشل تحميل الصورة ${i + 1}`)
                }
            }

            doc.end()
            
            stream.on('finish', () => {
                if (pageCount === 0) {
                    reject(new Error('فشل تحميل جميع الصور'))
                } else {
                    resolve({ pageCount })
                }
            })
            
            stream.on('error', reject)
            doc.on('error', reject)

        } catch (e) {
            reject(e)
        }
    })
}

let handler = async (m, { conn, text, usedPrefix, command }) => {
    const chatId = m.chat
    const session = sessions.get(m.sender) || {}

    if (command === 'manhwa_info') {
        const idx = parseInt(text)
        if (isNaN(idx) || !session.results) {
            await m.react('❌')
            return m.reply('❌ انتهت الجلسة، ابحث مجدداً.')
        }

        const manhwa = session.results[idx]
        if (!manhwa) {
            await m.react('❌')
            return m.reply('❌ المانهوا غير موجودة')
        }

        await m.react('⏳')
        await m.reply(`⏳ *جاري جلب فصول:* ${manhwa.title}...`)

        try {
            const res = await axios.get(API + '?url=' + encodeURIComponent(manhwa.url), { timeout: 60000 })
            const infoData = res.data

            if (!infoData.success) {
                await m.react('❌')
                return m.reply('❌ ' + (infoData.error || 'فشل جلب البيانات'))
            }

            const r = infoData.result
            const chapters = r.chapters || []

            sessions.set(m.sender, {
                ...session,
                manhwaTitle: r.title || manhwa.title,
                chapters: chapters,
                manhwaUrl: manhwa.url
            })

            let msg = `📚 *${r.title || manhwa.title}*\n`
            msg += `━━━━━━━━━━━━━━━━━━━━\n`
            msg += `📖 *إجمالي الفصول:* ${r.totalChapters || chapters.length}\n`

            await conn.sendMessage(chatId, { text: msg }, { quoted: m })

            if (chapters.length > 0) {
                const chData = makeChapterButtons(chapters, r.title || manhwa.title)
                await sendInteractive(conn, chatId, m, chData.title, chData.sections, chData.buttonTitle)
            } else {
                await m.reply('⚠️ لا توجد فصول متاحة')
            }
            await m.react('✅')
        } catch (e) {
            await m.react('❌')
            m.reply(`❌ ${e.message}`)
        }
        return
    }

    if (command === 'manhwa_download') {
        const chapterUrl = text.trim()
        if (!chapterUrl || !chapterUrl.includes('olympustaff.com/series/')) {
            await m.react('❌')
            return m.reply('❌ رابط الفصل غير صحيح')
        }

        await m.react('⏳')
        const statusMsg = await m.reply('📄 *جاري تحميل صور الفصل...*')

        const editStatus = async (txt) => {
            try {
                await conn.sendMessage(chatId, { text: txt, edit: statusMsg.key })
            } catch {
                await conn.sendMessage(chatId, { text: txt }, { quoted: m })
            }
        }

        try {
            await editStatus('📸 جاري جلب روابط الصور...')
            const images = await getChapterImages(chapterUrl)

            if (!images || images.length === 0) {
                await m.react('❌')
                return m.reply('❌ لا توجد صور في هذا الفصل')
            }

            await editStatus(`📸 تم العثور على ${images.length} صورة\n🔄 جاري تحميل الصور وإنشاء PDF...`)

            const outputPath = path.join(TMP_DIR, `manhwa_${Date.now()}.pdf`)
            const { pageCount } = await createPDF(images, outputPath)

            const pdfBuffer = fs.readFileSync(outputPath)
            const mangaTitle = session?.manhwaTitle || 'manhwa'
            
            const urlParts = chapterUrl.replace(/\/$/, '').split('/series/')
            const afterSlug = urlParts[1] ? urlParts[1].split('/') : []
            const chapterNum = afterSlug[afterSlug.length - 1] || '?'

            const filename = `${mangaTitle}-ch${chapterNum}.pdf`.replace(/[^\u0600-\u06FFa-zA-Z0-9._-]/g, '_')
            const caption =
                `📚 *${mangaTitle}*\n` +
                `📖 الفصل: ${chapterNum}\n` +
                `🗂️ الصفحات: ${pageCount}\n` +
                `📦 الحجم: ${(pdfBuffer.length / 1024 / 1024).toFixed(1)} MB\n` +
                `⚙️ By Vex Apis`

            await conn.sendMessage(m.chat, {
                document: pdfBuffer,
                mimetype: 'application/pdf',
                fileName: filename,
                caption,
            }, { quoted: m })

            try { fs.unlinkSync(outputPath) } catch {}

            await m.react('✅')
        } catch (e) {
            await m.react('❌')
            m.reply(`❌ فشل إنشاء PDF: ${e.message}`)
        }
        return
    }

    if (!text) {
        await m.react('❌')
        return m.reply(
            `📚 *بوت المانهوا*\n\n` +
            `📝 *الاستخدام:*\n` +
            `${usedPrefix}${command} <اسم المانهوا>\n\n` +
            `💡 *أمثلة:*\n` +
            `${usedPrefix}${command} solo leveling\n` +
            `${usedPrefix}${command} tower of god\n` +
            `${usedPrefix}${command} omniscient reader\n\n` +
            `📌 *اختر المانهوا من القائمة بعد البحث*\n` +
            `📌 *ثم اختر الفصل للتحميل كـ PDF*`
        )
    }

    await m.react('🔍')
    await m.reply(`🔍 *جاري البحث عن:* ${text}...`)

    try {
        const res = await axios.get(API + '?q=' + encodeURIComponent(text), { timeout: 30000 })
        const searchData = res.data

        if (!searchData.success || !searchData.results || !searchData.results.length) {
            await m.react('❌')
            return m.reply(`🔍 *لا توجد نتائج لـ:* "${text}"`)
        }

        const results = searchData.results.slice(0, 10)
        sessions.set(m.sender, { results })

        const sd = makeSearchButtons(results, text)
        await sendInteractive(conn, chatId, m, sd.title, sd.sections, sd.buttonTitle)
        await m.react('✅')
    } catch (e) {
        await m.react('❌')
        m.reply(`❌ *فشل البحث:* ${e.message}`)
    }
}

handler.help = ['مانهوا <اسم>']
handler.tags = ['download']
handler.command = ['مانهوا', 'manhwa', 'manhwa_info', 'manhwa_download']

export default handler
