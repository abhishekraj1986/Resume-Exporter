
const express = require('express');
const cors = require('cors');
const PDFDocument = require('pdfkit');
const { marked } = require('marked');
const pptxgen = require('pptxgenjs');

const app = express();
app.use(cors());
app.use(express.json({ limit: '5mb' }));

const PORT = process.env.PORT || 5000;

app.get(['/', '/api', '/api/'], (req, res) => {
    res.send('Resume Exporter Backend is Running!');
});

// ==========================================
// PROJECTS CONTENT FILTER
// ==========================================

function getProjectsOnlyMarkdown(markdown) {
    const tokens = marked.lexer(String(markdown || '').trim());
    const keptTokens = [];

    const unwantedHeadings = [
        'achievement',
        'achievements',
        'key achievements',
        'additional information',
        'declaration'
    ];

    for (const token of tokens) {
        if (token.type === 'heading') {
            const heading = String(token.text || '')
                .trim()
                .toLowerCase();

            if (unwantedHeadings.includes(heading)) {
                break;
            }
        }

        keptTokens.push(token.raw || '');
    }

    return keptTokens.join('');
}

// ==========================================
// MARKDOWN HELPERS FOR PDF
// ==========================================

function getInlineRuns(tokens, style = {}, runs = []) {
    if (!tokens) return runs;

    for (const token of tokens) {
        if (token.type === 'strong') {
            getInlineRuns(token.tokens, { ...style, bold: true }, runs);
        } else if (token.type === 'em') {
            getInlineRuns(token.tokens, { ...style, italic: true }, runs);
        } else if (token.type === 'link') {
            getInlineRuns(token.tokens, style, runs);
        } else if (token.type === 'br') {
            runs.push({ text: '\n', style });
        } else if (
            ['text', 'codespan', 'escape'].includes(token.type)
        ) {
            runs.push({ text: token.text, style });
        }
    }

    return runs;
}

function getFont(baseFont, style = {}) {
    const { bold, italic } = style;

    if (baseFont === 'Times-Roman') {
        if (bold && italic) return 'Times-BoldItalic';
        if (bold) return 'Times-Bold';
        if (italic) return 'Times-Italic';
        return 'Times-Roman';
    }

    if (bold && italic) return 'Helvetica-BoldOblique';
    if (bold) return 'Helvetica-Bold';
    if (italic) return 'Helvetica-Oblique';

    return 'Helvetica';
}

function renderInline(
    doc,
    tokens,
    baseFont,
    color,
    size,
    indent = 0,
    prefix = ''
) {
    const runs = getInlineRuns(tokens);

    if (prefix) {
        runs.unshift({ text: prefix, style: {} });
    }

    if (runs.length === 0) {
        doc.font(baseFont)
            .fontSize(size)
            .fillColor(color)
            .text('', { indent });
        return;
    }

    runs.forEach((run, index) => {
        doc.font(getFont(baseFont, run.style))
            .fontSize(size)
            .fillColor(color)
            .text(run.text, {
                continued: index !== runs.length - 1,
                indent: index === 0 ? indent : 0,
                lineGap: 3
            });
    });
}

function renderMarkdown(doc, content, baseFont, headingColor) {
    const tokens = marked.lexer(content || 'Not provided');

    for (const token of tokens) {
        if (token.type === 'space') continue;

        if (token.type === 'heading') {
            doc.moveDown(0.5);

            const headingSize =
                token.depth === 1 ? 16 :
                token.depth === 2 ? 14 : 12;

            const runs = getInlineRuns(token.tokens);

            runs.forEach((run, index) => {
                doc.font(getFont(baseFont, {
                    ...run.style,
                    bold: true
                }))
                    .fontSize(headingSize)
                    .fillColor(headingColor)
                    .text(run.text, {
                        continued: index !== runs.length - 1
                    });
            });

            doc.moveDown(0.2);

        } else if (token.type === 'paragraph') {
            renderInline(
                doc,
                token.tokens,
                baseFont,
                '#333333',
                11
            );

            doc.moveDown(0.3);

        } else if (token.type === 'list') {
            for (const item of token.items) {
                const itemTokens = item.tokens || [];

                for (const itemToken of itemTokens) {
                    if (
                        itemToken.type === 'text' ||
                        itemToken.type === 'paragraph'
                    ) {
                        renderInline(
                            doc,
                            itemToken.tokens || [],
                            baseFont,
                            '#333333',
                            11,
                            15,
                            '• '
                        );
                    }
                }
            }

            doc.moveDown(0.3);

        } else if (token.type === 'code') {
            doc.font('Courier')
                .fontSize(9)
                .fillColor('#333333')
                .text(token.text, {
                    indent: 12,
                    lineGap: 3
                });

            doc.moveDown(0.3);

        } else if (token.type === 'blockquote') {
            renderMarkdown(
                doc,
                token.tokens.map(item => item.raw).join(''),
                baseFont,
                headingColor
            );
        }
    }
}

// ==========================================
// PDF GENERATION API
// ==========================================

app.post('/api/generate-pdf', (req, res) => {
    try {
        const resume = req.body || {};

        const allowedTemplates = [
            'modern',
            'classic',
            'minimal'
        ];

        const template = allowedTemplates.includes(resume.template)
            ? resume.template
            : 'modern';

        const doc = new PDFDocument({
            margin: 50
        });

        let headingColor = '#2563eb';
        let font = 'Helvetica';
        let headerAlign = 'left';

        if (template === 'classic') {
            headingColor = '#222222';
            font = 'Times-Roman';
            headerAlign = 'center';
        } else if (template === 'minimal') {
            headingColor = '#475569';
        }

        res.setHeader('Content-Type', 'application/pdf');

        res.setHeader(
            'Content-Disposition',
            'attachment; filename="My-Resume.pdf"'
        );

        doc.pipe(res);

        doc.font(font)
            .fontSize(24)
            .fillColor(headingColor)
            .text(resume.name || 'Your Name', {
                align: headerAlign
            });

        doc.moveDown(0.3);

        doc.font(font)
            .fontSize(14)
            .fillColor('#333333')
            .text(resume.role || 'Professional', {
                align: headerAlign
            });

        doc.moveDown();

        doc.font(font)
            .fontSize(10)
            .fillColor('#555555')
            .text(`Email: ${resume.email || ''}`)
            .text(`Phone: ${resume.phone || ''}`)
            .text(`Address: ${resume.address || ''}`);

        doc.moveDown();

        doc.moveTo(50, doc.y)
            .lineTo(545, doc.y)
            .strokeColor(headingColor)
            .stroke();

        const addSection = (title, content) => {
            doc.moveDown();

            doc.font(font)
                .fontSize(15)
                .fillColor(headingColor)
                .text(title);

            doc.moveDown(0.3);

            const sectionContent = title === 'Projects'
                ? getProjectsOnlyMarkdown(content)
                : content;

            renderMarkdown(
                doc,
                sectionContent,
                font,
                headingColor
            );
        };

        addSection('Professional Summary', resume.summary);
        addSection('Education', resume.education);
        addSection('Skills', resume.skills);
        addSection('Experience', resume.experience);
        addSection('Projects', resume.projects);

        doc.end();

    } catch (error) {
        console.error('PDF Error:', error);

        if (!res.headersSent) {
            res.status(500).send('PDF generation failed');
        }
    }
});

// ==========================================
// POWERPOINT MARKDOWN HELPERS
// ==========================================

function pptInlineRuns(tokens, style = {}, runs = []) {
    if (!tokens) return runs;

    for (const token of tokens) {
        if (token.type === 'strong' || token.type === 'em') {
            pptInlineRuns(token.tokens, {
                ...style,
                ...(token.type === 'strong'
                    ? { bold: true }
                    : { italic: true })
            }, runs);

        } else if (token.type === 'link') {
            pptInlineRuns(token.tokens, {
                ...style,
                color: '2563EB',
                underline: true
            }, runs);

        } else if (token.type === 'br') {
            runs.push({
                text: '\n',
                options: { ...style, breakLine: true }
            });

        } else if (
            ['text', 'codespan', 'escape'].includes(token.type)
        ) {
            if (token.text) {
                runs.push({
                    text: token.text,
                    options: { ...style }
                });
            }

        } else if (token.type === 'del') {
            pptInlineRuns(token.tokens, {
                ...style,
                strike: true
            }, runs);
        }
    }

    return runs;
}

function makePptBlocks(markdown) {
    const tokens = marked.lexer(String(markdown || '').trim());
    const blocks = [];

    for (const token of tokens) {
        if (token.type === 'heading') {
            blocks.push({
                type: 'heading',
                runs: pptInlineRuns(token.tokens),
                text: token.text || ''
            });

        } else if (token.type === 'paragraph') {
            blocks.push({
                type: 'paragraph',
                runs: pptInlineRuns(token.tokens),
                text: token.text || ''
            });

        } else if (token.type === 'list') {
            for (const item of token.items || []) {
                const itemText = (item.text || '').trim();

                if (itemText) {
                    const inlineTokens =
                        marked.lexer(itemText)[0]?.tokens ||
                        [{ type: 'text', text: itemText }];

                    blocks.push({
                        type: 'bullet',
                        runs: pptInlineRuns(inlineTokens),
                        text: itemText,
                        ordered: Boolean(token.ordered)
                    });
                }
            }

        } else if (token.type === 'blockquote') {
            const quote = (token.tokens || [])
                .map(part => part.text || part.raw || '')
                .join(' ')
                .trim();

            if (quote) {
                blocks.push({
                    type: 'quote',
                    runs: [{
                        text: quote,
                        options: { italic: true }
                    }],
                    text: quote
                });
            }

        } else if (token.type === 'code') {
            blocks.push({
                type: 'code',
                runs: [{ text: token.text || '' }],
                text: token.text || ''
            });
        }
    }

    return blocks;
}

// ==========================================
// POWERPOINT PAGINATION
// ==========================================

const PPT_CONTENT_START_Y = 1.34;
const PPT_CONTENT_END_Y = 6.96;
const PPT_CONTENT_GAP = 0.035;

function getPptBlockLayout(block) {
    const isHeading = block.type === 'heading';
    const isBullet = block.type === 'bullet';

    const fontSize = isHeading
        ? 17
        : block.type === 'code' ? 11 : 14;

    const text = String(block.text || '');
    const charsPerLine = isHeading ? 88 : 112;

    const approxLines = Math.max(
        1,
        Math.ceil(text.length / charsPerLine)
    );

    const height = Math.max(
        0.27,
        Math.min(approxLines * (fontSize / 48), 1.45)
    );

    return {
        isHeading,
        isBullet,
        fontSize,
        height,
        gap: isHeading ? 0.055 : PPT_CONTENT_GAP
    };
}

function paginatePptSections(sections) {
    const pages = [];
    const availableHeight =
        PPT_CONTENT_END_Y - PPT_CONTENT_START_Y;

    for (const [sectionTitle, content] of sections) {
        // Projects section se unwanted content remove karo
        const sectionContent = sectionTitle === 'Projects'
            ? getProjectsOnlyMarkdown(content)
            : content;

        const blocks = makePptBlocks(sectionContent);

        const sectionBlocks = blocks.length
            ? blocks
            : [{
                type: 'paragraph',
                text: 'Not provided',
                runs: [{ text: 'Not provided' }]
            }];

        let currentPageBlocks = [];
        let usedHeight = 0;

        for (const block of sectionBlocks) {
            const layout = getPptBlockLayout(block);
            const blockHeight = layout.height + layout.gap;

            if (
                currentPageBlocks.length > 0 &&
                usedHeight + blockHeight > availableHeight
            ) {
                pages.push({
                    title: sectionTitle,
                    blocks: currentPageBlocks
                });

                currentPageBlocks = [];
                usedHeight = 0;
            }

            currentPageBlocks.push(block);
            usedHeight += blockHeight;
        }

        if (currentPageBlocks.length > 0) {
            pages.push({
                title: sectionTitle,
                blocks: currentPageBlocks
            });
        }
    }

    return pages;
}

// ==========================================
// POWERPOINT CONTENT SLIDE DESIGN
// ==========================================

function addPptContentSlide(
    pptx,
    title,
    blocks,
    pageNumber,
    totalPages
) {
    const slide = pptx.addSlide();

    slide.background = {
        color: 'FFFFFF'
    };

    slide.addText(title, {
        x: 0.65,
        y: 0.35,
        w: 12,
        h: 0.65,
        fontFace: 'Aptos Display',
        fontSize: 26,
        bold: true,
        color: '1D4ED8',
        margin: 0,
        fit: 'shrink'
    });

    slide.addShape(pptx.ShapeType.line, {
        x: 0.65,
        y: 1.12,
        w: 12,
        h: 0,
        line: {
            color: '1D4ED8',
            width: 1.5
        }
    });

    let y = PPT_CONTENT_START_Y;

    for (const block of blocks) {
        const layout = getPptBlockLayout(block);

        const {
            isHeading,
            isBullet,
            fontSize,
            height,
            gap
        } = layout;

        const options = {
            x: isBullet ? 1.05 : 0.85,
            y,
            w: isBullet ? 11.2 : 11.5,
            h: height,
            fontFace: block.type === 'code'
                ? 'Consolas'
                : 'Aptos',
            fontSize,
            color: isHeading
                ? '1E40AF'
                : block.type === 'quote'
                    ? '475569'
                    : '333333',
            bold: isHeading,
            italic: block.type === 'quote',
            valign: 'mid',
            margin: 0.03,
            breakLine: false,
            fit: 'shrink',
            paraSpaceAfterPt: 4,

            ...(isBullet ? {
                bullet: block.ordered
                    ? { type: 'number' }
                    : { indent: 14 },
                hanging: 4
            } : {})
        };

        const runs = block.runs?.length
            ? block.runs
            : [{ text: block.text || '' }];

        slide.addText(runs, options);

        y += height + gap;
    }

    slide.addText(
        `Resume Exporter  •  ${pageNumber}/${totalPages}`,
        {
            x: 0.65,
            y: 7.12,
            w: 12,
            h: 0.18,
            fontSize: 9,
            color: '94A3B8',
            align: 'right',
            margin: 0
        }
    );
}

// ==========================================
// POWERPOINT GENERATION API
// ==========================================

app.post('/api/generate-ppt', async (req, res) => {
    try {
        const resume = req.body || {};

        const pptx = new pptxgen();

        pptx.layout = 'LAYOUT_WIDE';
        pptx.author = resume.name || 'Resume Exporter';
        pptx.subject = 'Professional Resume Presentation';
        pptx.title = `${resume.name || 'Resume'} - Presentation`;

        pptx.theme = {
            headFontFace: 'Aptos Display',
            bodyFontFace: 'Aptos',
            lang: 'en-US'
        };

        // ======================================
        // INTRODUCTION SLIDE
        // ======================================

        const intro = pptx.addSlide();

        intro.background = {
            color: 'EFF6FF'
        };

        intro.addShape(pptx.ShapeType.rect, {
            x: 0,
            y: 0,
            w: 0.22,
            h: 7.5,
            line: {
                color: '2563EB',
                transparency: 100
            },
            fill: {
                color: '2563EB'
            }
        });

        intro.addText(resume.name || 'Your Name', {
            x: 0.9,
            y: 2,
            w: 11.5,
            h: 0.85,
            fontFace: 'Aptos Display',
            fontSize: 38,
            bold: true,
            color: '1D4ED8',
            align: 'center',
            margin: 0.04,
            fit: 'shrink'
        });

        intro.addText(resume.role || 'Professional', {
            x: 1,
            y: 3,
            w: 11.2,
            h: 0.55,
            fontSize: 24,
            color: '334155',
            align: 'center',
            margin: 0.03,
            fit: 'shrink'
        });

        const contact = [
            resume.email,
            resume.phone,
            resume.address
        ].filter(Boolean).join('  |  ');

        if (contact) {
            intro.addText(contact, {
                x: 0.9,
                y: 4,
                w: 11.5,
                h: 0.55,
                fontSize: 14,
                color: '64748B',
                align: 'center',
                margin: 0.03,
                fit: 'shrink'
            });
        }

        intro.addText('PROFESSIONAL RESUME', {
            x: 1,
            y: 6.65,
            w: 11,
            h: 0.25,
            fontSize: 10,
            bold: true,
            charSpacing: 2,
            color: '64748B',
            align: 'center',
            margin: 0
        });

        // ======================================
        // RESUME SECTIONS
        // ======================================

        const sections = [
            ['Professional Summary', resume.summary],
            ['Education', resume.education],
            ['Skills', resume.skills],
            ['Experience', resume.experience],
            ['Projects', resume.projects]
        ];

        const pages = paginatePptSections(sections);

        pages.forEach((page, index) => {
            addPptContentSlide(
                pptx,
                page.title,
                page.blocks,
                index + 1,
                pages.length
            );
        });

        // ======================================
        // GENERATE POWERPOINT FILE
        // ======================================

        const pptxBuffer = await pptx.write({
            outputType: 'nodebuffer'
        });

        res.setHeader(
            'Content-Type',
            'application/vnd.openxmlformats-officedocument.presentationml.presentation'
        );

        res.setHeader(
            'Content-Disposition',
            'attachment; filename="My-Resume-Presentation.pptx"'
        );

        res.send(pptxBuffer);

    } catch (error) {
        console.error('PowerPoint Error:', error);

        if (!res.headersSent) {
            res.status(500).send('PowerPoint generation failed');
        }
    }
});

// ==========================================
// START SERVER
// ==========================================

if (require.main === module) {
    app.listen(PORT, () => {
        console.log(`Server running on http://localhost:${PORT}`);
    });
}

module.exports = app;
