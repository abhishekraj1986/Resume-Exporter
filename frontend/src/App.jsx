
import { useState } from 'react'
import ReactMarkdown from 'react-markdown'
import './App.css'

function App() {
  const [template, setTemplate] = useState('modern')

  const [resume, setResume] = useState({
    name: 'Your Name',
    role: 'Frontend Developer',
    email: 'your@email.com',
    phone: '+91 9876543210',
    address: 'Your City, India',
    summary: 'Write a short professional summary about yourself.',
    education: 'B.Tech - Computer Science',
    skills: 'React, JavaScript, HTML, CSS',
    experience: 'Fresher',
    projects: '**Resume Exporter**\n- Built using React and Node.js\n- Supports PDF export'
  })

  const [loading, setLoading] = useState(false)

  const updateField = (e) => {
    setResume({
      ...resume,
      [e.target.name]: e.target.value
    })
  }

  const downloadPDF = async () => {
    try {
      setLoading(true)

      const response = await fetch(
        'http://localhost:5000/api/generate-pdf',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            ...resume,
            template
          })
        }
      )

      if (!response.ok) {
        throw new Error('PDF generation failed')
      }

      const blob = await response.blob()
      const url = window.URL.createObjectURL(blob)

      const link = document.createElement('a')
      link.href = url
      link.download = 'My-Resume.pdf'

      document.body.appendChild(link)
      link.click()
      link.remove()

      window.URL.revokeObjectURL(url)

      alert('Resume PDF downloaded successfully!')

    } catch (error) {
      console.error(error)
      alert('PDF download failed. Please check backend server.')

    } finally {
      setLoading(false)
    }
  }

  const markdownFields = [
    'summary',
    'education',
    'skills',
    'experience',
    'projects'
  ]

  return (
    <div className="app">

      {/* Navbar */}
      <header className="navbar">
        <h2>
          Resume<span>Craft.</span>
        </h2>

        <button
          className="download-btn"
          onClick={downloadPDF}
          disabled={loading}
        >
          {loading ? 'Generating PDF...' : 'Download PDF'}
        </button>
      </header>

      <main className="workspace">

        {/* Resume Editor */}
        <section className="editor">

          <h2>Build Your Resume</h2>
          <p className="subtitle">
            Fill in your details below.
          </p>

          {/* Template Selection */}
          <h3 className="template-heading">
            Choose Template
          </h3>

          <div className="template-options">

            {['modern', 'classic', 'minimal'].map((item) => (
              <button
                key={item}
                className={`template-btn ${template === item ? 'active' : ''
                  }`}
                onClick={() => setTemplate(item)}
              >
                {item.charAt(0).toUpperCase() + item.slice(1)}
              </button>
            ))}

          </div>

          <h3 className="form-heading">
            Personal Information
          </h3>

          {/* Input Fields */}
          {Object.entries(resume).map(([key, value]) => (

            <div className="field" key={key}>

              <label>
                {key.charAt(0).toUpperCase() + key.slice(1)}
              </label>

              {markdownFields.includes(key) ? (

                <textarea
                  name={key}
                  value={value}
                  onChange={updateField}
                  placeholder={`Enter your ${key}. Markdown is supported.`}
                  rows={4}
                />

              ) : (

                <input
                  name={key}
                  value={value}
                  onChange={updateField}
                />

              )}

              {markdownFields.includes(key) && (
                <small className="markdown-hint">
                  Markdown supported: **bold**, *italic*, - bullet
                </small>
              )}

            </div>

          ))}

        </section>

        {/* Live Resume Preview */}
        <section className="preview-section">

          <h2>Live Preview</h2>

          <div className={`resume-paper ${template}`}>

            <div className="resume-header">

              <h1>{resume.name}</h1>

              <h3>{resume.role}</h3>

              <p className="contact">
                {resume.email} | {resume.phone}
                <br />
                {resume.address}
              </p>

            </div>

            <hr />

            <h3>Professional Summary</h3>

            <div className="markdown-content">
              <ReactMarkdown>
                {resume.summary}
              </ReactMarkdown>
            </div>

            <h3>Education</h3>

            <div className="markdown-content">
              <ReactMarkdown>
                {resume.education}
              </ReactMarkdown>
            </div>

            <h3>Skills</h3>

            <div className="markdown-content">
              <ReactMarkdown>
                {resume.skills}
              </ReactMarkdown>
            </div>

            <h3>Experience</h3>

            <div className="markdown-content">
              <ReactMarkdown>
                {resume.experience}
              </ReactMarkdown>
            </div>

            <h3>Projects</h3>

            <div className="markdown-content">
              <ReactMarkdown>{resume.projects}</ReactMarkdown>
            </div>

          </div>

        </section>

      </main>

    </div>
  )
}

export default App
