
const express = require('express');
const cors = require('cors');
const PDFDocument = require('pdfkit');
const { marked } = require('marked');

const app = express();

app.use(cors());
app.use(express.json());

const PORT = 5000;

app.get('/', (req, res) => {
    res.send('Resume Exporter Backend is Running!');
});

// Convert Markdown inline tokens into formatted PDF text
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

// Select the correct PDF font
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

// Render inline Markdown formatting
function renderInline(doc, tokens, baseFont, color, size, indent = 0, prefix = '') {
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

// Render Markdown blocks
function renderMarkdown(doc, content, baseFont, headingColor) {
    const tokens = marked.lexer(content || 'Not provided');

    for (const token of tokens) {
        if (token.type === 'space') {
            continue;
        }

        if (token.type === 'heading') {
            doc.moveDown(0.5);

            const headingSize = token.depth === 1 ? 16 :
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
        }

        else if (token.type === 'paragraph') {
            renderInline(
                doc,
                token.tokens,
                baseFont,
                '#333333',
                11
            );

            doc.moveDown(0.3);
        }

        else if (token.type === 'list') {
            for (const item of token.items) {
                const itemTokens = item.tokens || [];

                for (const itemToken of itemTokens) {
                    if (itemToken.type === 'text' ||
                        itemToken.type === 'paragraph') {

                        renderInline(
                            doc,
                            itemToken.tokens || [],
                            baseFont,
                            '#333333',
                            11,
                            15,
                            token.ordered ? '• ' : '• '
                        );
                    }
                }
            }

            doc.moveDown(0.3);
        }

        else if (token.type === 'code') {
            doc.font('Courier')
                .fontSize(9)
                .fillColor('#333333')
                .text(token.text, {
                    indent: 12,
                    lineGap: 3
                });

            doc.moveDown(0.3);
        }

        else if (token.type === 'blockquote') {
            renderMarkdown(
                doc,
                token.tokens.map(item => item.raw).join(''),
                baseFont,
                headingColor
            );
        }
    }
}

// PDF Generation API
app.post('/api/generate-pdf', (req, res) => {
    try {
        const resume = req.body || {};

        const allowedTemplates = ['modern', 'classic', 'minimal'];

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

        // Resume Header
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

        // Contact Information
        doc.font(font)
            .fontSize(10)
            .fillColor('#555555')
            .text(`Email: ${resume.email || ''}`)
            .text(`Phone: ${resume.phone || ''}`)
            .text(`Address: ${resume.address || ''}`);

        doc.moveDown();

        // Divider
        doc.moveTo(50, doc.y)
            .lineTo(545, doc.y)
            .strokeColor(headingColor)
            .stroke();

        // Resume Sections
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

// Start Server
app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});
