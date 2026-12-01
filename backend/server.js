
const express = require('express');
const cors = require('cors');
const PDFDocument = require('pdfkit');
const { marked } = require('marked');
const pptxgen = require('pptxgenjs');

const app = express();

app.use(cors());
app.use(express.json({ limit: '5mb' }));

const PORT = 5000;

app.get('/', (req, res) => {
    res.send('Resume Exporter Backend is Running!');
});

// ==========================================
// MARKDOWN HELPERS FOR PDF
// ==========================================

function getInlineRuns(tokens, style = {}, runs = []) {
    if (!tokens) return runs;

    for (const token of tokens) {
        if (token.type === 'strong') {
            getInlineRuns(token.tokens, {
                ...style,
                bold: true
            }, runs);
        } else if (token.type === 'em') {
            getInlineRuns(token.tokens, {
                ...style,
                italic: true
            }, runs);
        } else if (token.type === 'link') {
            getInlineRuns(token.tokens, style, runs);
        } else if (token.type === 'br') {
            runs.push({ text: '\n', style });
        } else if (
            token.type === 'text' ||
            token.type === 'codespan'
        ) {
            runs.push({
                text: token.text,
                style
            });
        } else if (token.type === 'escape') {
            runs.push({
                text: token.text,
                style
            });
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
        runs.unshift({
            text: prefix,
            style: {}
        });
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
        if (token.type === 'space') {
            continue;
        }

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

            renderMarkdown(
                doc,
                content,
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

        const headingColor = '2563EB';
        const textColor = '333333';

        // Create introduction slide
        const introSlide = pptx.addSlide();

        introSlide.background = {
            color: 'F1F5F9'
        };

        introSlide.addText(resume.name || 'Your Name', {
            x: 0.8,
            y: 2,
            w: 11.5,
            h: 0.8,
            fontSize: 36,
            bold: true,
            color: headingColor,
            align: 'center',
            breakLine: false,
            fit: 'shrink'
        });

        introSlide.addText(resume.role || 'Professional', {
            x: 0.8,
            y: 3,
            w: 11.5,
            h: 0.5,
            fontSize: 24,
            color: textColor,
            align: 'center',
            fit: 'shrink'
        });

        introSlide.addText(
            `${resume.email || ''}   |   ${resume.phone || ''}`,
            {
                x: 0.8,
                y: 4,
                w: 11.5,
                h: 0.4,
                fontSize: 16,
                color: '64748B',
                align: 'center',
                fit: 'shrink'
            }
        );

        // Helper to create content slides
        const addSlide = (title, content) => {
            const slide = pptx.addSlide();

            slide.background = {
                color: 'FFFFFF'
            };

            slide.addText(title, {
                x: 0.6,
                y: 0.4,
                w: 12,
                h: 0.7,
                fontFace: 'Aptos Display',
                fontSize: 28,
                bold: true,
                color: headingColor,
                fit: 'shrink'
            });

            slide.addShape(pptx.ShapeType.line, {
                x: 0.6,
                y: 1.25,
                w: 12,
                h: 0,
                line: {
                    color: headingColor,
                    width: 1.5
                }
            });

            slide.addText(content || 'Not provided', {
                x: 0.8,
                y: 1.6,
                w: 11.5,
                h: 5,
                fontFace: 'Aptos',
                fontSize: 20,
                color: textColor,
                valign: 'top',
                margin: 0.1,
                breakLine: false,
                fit: 'shrink',
                paraSpaceAfterPt: 12
            });

            slide.addText('Resume Exporter', {
                x: 0.6,
                y: 7.1,
                w: 12,
                h: 0.2,
                fontSize: 9,
                color: '888888',
                align: 'right'
            });
        };

        // Create remaining slides
        addSlide(
            'Professional Summary',
            resume.summary
        );

        addSlide(
            'Education',
            resume.education
        );

        addSlide(
            'Skills',
            resume.skills
        );

        addSlide(
            'Experience',
            resume.experience
        );

        addSlide(
            'Projects',
            resume.projects
        );

        // Generate PowerPoint buffer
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

app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});
