import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  BookOpen,
  Building2,
  CheckCircle2,
  Compass,
  Cpu,
  FileText,
  GraduationCap,
  Layers,
  Loader2,
  Mail,
  Menu,
  Quote,
  Send,
  ShieldCheck,
  Target,
  Users,
  X,
} from 'lucide-react';
import { NexoraLogo } from '../components/NexoraLogo';
import api from '../services/api';

const CONTACT_CATEGORIES = [
  'Institutional Onboarding',
  'Login / Account Access',
  'Bug Report',
  'General Inquiry',
];

export const HomePage: React.FC = () => {
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (location.hash) {
      const target = document.querySelector(location.hash);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth' });
      }
    }
  }, [location.hash]);
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactInst, setContactInst] = useState('');
  const [contactCat, setContactCat] = useState(CONTACT_CATEGORIES[0]);
  const [contactSubject, setContactSubject] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [sendingContact, setSendingContact] = useState(false);
  const [contactSuccess, setContactSuccess] = useState<string | null>(null);
  const [contactError, setContactError] = useState<string | null>(null);

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendingContact(true);
    setContactSuccess(null);
    setContactError(null);
    try {
      const res = await api.post<{ ticket_code: string; message: string }>('/support/contact', {
        sender_name: contactName.trim(),
        sender_email: contactEmail.trim(),
        institution: contactInst.trim(),
        category: contactCat,
        subject: contactSubject.trim(),
        message: contactMessage.trim(),
        website: honeypot,
      });
      setContactSuccess(res.data.message);
      setContactName('');
      setContactEmail('');
      setContactInst('');
      setContactSubject('');
      setContactMessage('');
    } catch (err: any) {
      setContactError(err?.response?.data?.detail || 'Could not send message. Please check fields and try again.');
    } finally {
      setSendingContact(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900">
      {/* Sticky Top Navigation */}
      <header className="sticky top-0 z-50 bg-white/95 backdrop-blur border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <Link to="/" aria-label="NEXORA Home">
            <NexoraLogo />
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a href="#features" className="hover:text-[#0B1F3A] transition">Features</a>
            <a href="#how-it-works" className="hover:text-[#0B1F3A] transition">How It Works</a>
            <a href="#roles" className="hover:text-[#0B1F3A] transition">For Students</a>
            <a href="#roles" className="hover:text-[#0B1F3A] transition">For Universities</a>
            <a href="#about" className="hover:text-[#0B1F3A] transition">About</a>
            <a href="#contact" className="hover:text-[#0B1F3A] transition">Contact</a>
          </nav>

          <div className="hidden md:flex items-center gap-4">
            <a href="#contact" className="text-xs text-slate-500 hover:text-[#0F766E] hidden lg:inline transition">
              Contact support for institutional access
            </a>
            <Link
              to="/login"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#1E3A8A] transition shadow-sm"
            >
              Login
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <button
            className="md:hidden p-2 rounded-lg text-slate-700 hover:bg-slate-100"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            aria-label="Toggle navigation menu"
          >
            {mobileMenuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-3">
            <a href="#features" onClick={() => setMobileMenuOpen(false)} className="block text-sm font-medium text-slate-700 py-1">Features</a>
            <a href="#how-it-works" onClick={() => setMobileMenuOpen(false)} className="block text-sm font-medium text-slate-700 py-1">How It Works</a>
            <a href="#roles" onClick={() => setMobileMenuOpen(false)} className="block text-sm font-medium text-slate-700 py-1">For Students</a>
            <a href="#roles" onClick={() => setMobileMenuOpen(false)} className="block text-sm font-medium text-slate-700 py-1">For Universities</a>
            <a href="#about" onClick={() => setMobileMenuOpen(false)} className="block text-sm font-medium text-slate-700 py-1">About</a>
            <a href="#contact" onClick={() => setMobileMenuOpen(false)} className="block text-sm font-medium text-slate-700 py-1">Contact</a>
            <Link
              to="/login"
              className="block w-full text-center px-5 py-2.5 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold"
            >
              Login to NEXORA
            </Link>
          </div>
        )}
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden bg-white border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-6">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-teal-50 border border-teal-200 text-[#0F766E] text-xs font-semibold">
              <Cpu className="h-3.5 w-3.5" />
              Agentic AI Curriculum & Career Intelligence
            </div>
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-[#0B1F3A] leading-[1.14]">
              Bridge the Gap Between University Learning and Industry Readiness.
            </h1>
            <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
              NEXORA uses specialized AI agents to align university curricula, student skills,
              certifications, ATS resumes, and career pathways with real-time industry demand—while
              keeping faculty governance at the center.
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-2">
              <Link
                to="/login"
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#1E3A8A] transition shadow-md"
              >
                Login to NEXORA
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href="#features"
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-slate-100 text-[#0B1F3A] text-sm font-semibold hover:bg-slate-200 transition"
              >
                Explore Features
              </a>
            </div>
            <p className="text-xs text-slate-500">
              Institutional access only. Contact your college administrator or{' '}
              <a href="#contact" className="font-semibold text-[#0F766E] hover:underline">
                send a support inquiry
              </a>
              .
            </p>
          </div>

          <div className="lg:col-span-6">
            <div className="relative rounded-2xl overflow-hidden shadow-xl border border-slate-200 bg-slate-100">
              <img
                src="https://images.unsplash.com/photo-1522202176988-66273c2fd55f?auto=format&fit=crop&w=1200&q=80"
                alt="Diverse university students collaborating with laptops in a modern campus setting"
                className="w-full h-[340px] sm:h-[410px] object-cover"
              />
              <div className="bg-white/95 backdrop-blur px-4 py-2.5 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
                <span>Academic-Industry Alignment Workspace</span>
                <span className="text-slate-400">Photo: Unsplash (Brooke Cagle)</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Trust Strip */}
      <section className="bg-[#0B1F3A] text-white py-5">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm">
          <span className="font-semibold tracking-wide text-teal-300">
            Built for colleges, faculty, and students.
          </span>
          <div className="flex flex-wrap items-center gap-6 text-slate-300 text-xs sm:text-sm">
            <span className="flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4 text-teal-400" /> Human-in-the-Loop Governance</span>
            <span className="flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4 text-teal-400" /> Explainable Agentic AI</span>
            <span className="flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4 text-teal-400" /> Role-Gated Access</span>
          </div>
        </div>
      </section>

      {/* Problem & Solution */}
      <section id="about" className="py-16 lg:py-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div className="card-surface p-8 border-l-4 border-l-amber-500">
            <span className="text-xs font-bold uppercase tracking-wider text-amber-600">The Challenge</span>
            <h2 className="text-2xl font-bold text-[#0B1F3A] mt-2">
              Industry Evolves Faster Than Static Syllabi
            </h2>
            <p className="text-slate-600 mt-3 leading-relaxed">
              Universities update curricula periodically, while employer expectations shift every quarter.
              Students often graduate with strong theoretical foundations but lack clarity on missing
              practical tools, target-role certifications, and ATS-ready project positioning.
            </p>
            <ul className="mt-5 space-y-2.5 text-sm text-slate-700">
              <li className="flex items-start gap-2.5">
                <span className="h-2 w-2 rounded-full bg-amber-500 mt-1.5 shrink-0" />
                Manual curriculum reviews miss emerging frameworks and lab skills.
              </li>
              <li className="flex items-start gap-2.5">
                <span className="h-2 w-2 rounded-full bg-amber-500 mt-1.5 shrink-0" />
                Students search disconnected portals without knowing their exact skill gaps.
              </li>
            </ul>
          </div>

          <div className="card-surface p-8 border-l-4 border-l-[#0F766E]">
            <span className="text-xs font-bold uppercase tracking-wider text-[#0F766E]">The NEXORA Solution</span>
            <h2 className="text-2xl font-bold text-[#0B1F3A] mt-2">
              Unified Multi-Agent Intelligence &amp; Student Guidance
            </h2>
            <p className="text-slate-600 mt-3 leading-relaxed">
              NEXORA connects university syllabi with live industry skill taxonomies. Specialized AI agents
              evaluate student readiness, recommend syllabus and external courses, map certifications, score
              ATS resumes, and match verified skills to real jobs.
            </p>
            <ul className="mt-5 space-y-2.5 text-sm text-slate-700">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="h-4 w-4 text-[#0F766E] mt-0.5 shrink-0" />
                Curriculum gap analysis &amp; explainable student skill diagnostics.
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="h-4 w-4 text-[#0F766E] mt-0.5 shrink-0" />
                AI never modifies official curricula without faculty review and approval.
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* Feature Cards for 4 Roles */}
      <section id="roles" className="py-16 bg-white border-y border-slate-200/80">
        <div id="features" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <span className="text-xs font-bold uppercase tracking-wider text-[#0F766E]">Role-Based Ecosystem</span>
            <h2 className="text-3xl font-extrabold text-[#0B1F3A] mt-2">
              Designed for Every Academic Stakeholder
            </h2>
            <p className="text-slate-600 mt-3">
              Phase 1 delivers the complete Student Experience alongside role-gated portals for Faculty,
              University Leadership, and Administrators.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="card-surface p-6 hover:shadow-md transition">
              <div className="h-11 w-11 rounded-xl bg-teal-50 text-[#0F766E] flex items-center justify-center mb-4">
                <GraduationCap className="h-6 w-6" />
              </div>
              <span className="inline-block text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-teal-50 text-[#0F766E] mb-2">
                Live in Phase 1
              </span>
              <h3 className="text-lg font-bold text-[#0B1F3A]">For Students</h3>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                Course Agent, Free &amp; Paid Certifications, Mock Exam Skill Analysis, ATS Resume Builder with PDF export, and Job Matching.
              </p>
            </div>

            <div className="card-surface p-6 hover:shadow-md transition">
              <div className="h-11 w-11 rounded-xl bg-indigo-50 text-[#1E3A8A] flex items-center justify-center mb-4">
                <BookOpen className="h-6 w-6" />
              </div>
              <span className="inline-block text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 mb-2">
                Phase 2 Governance
              </span>
              <h3 className="text-lg font-bold text-[#0B1F3A]">For Faculty</h3>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                Upload syllabi and lab manuals, review AI-detected skill gaps, and approve, modify, or defer curriculum updates.
              </p>
            </div>

            <div className="card-surface p-6 hover:shadow-md transition">
              <div className="h-11 w-11 rounded-xl bg-slate-100 text-[#0B1F3A] flex items-center justify-center mb-4">
                <Building2 className="h-6 w-6" />
              </div>
              <span className="inline-block text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 mb-2">
                Phase 2 Leadership
              </span>
              <h3 className="text-lg font-bold text-[#0B1F3A]">For Universities</h3>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                Monitor department-wide industry alignment, simulate credit/prerequisite impacts, and export NAAC/NBA readiness reports.
              </p>
            </div>

            <div className="card-surface p-6 hover:shadow-md transition">
              <div className="h-11 w-11 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center mb-4">
                <ShieldCheck className="h-6 w-6" />
              </div>
              <span className="inline-block text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 mb-2">
                Phase 2 Operations
              </span>
              <h3 className="text-lg font-bold text-[#0B1F3A]">For Administrators</h3>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                Manage institutional accounts, role permissions, AI recommendation audit logs, and industry data pipelines.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works (4 Steps) */}
      <section id="how-it-works" className="py-16 lg:py-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto mb-12">
          <span className="text-xs font-bold uppercase tracking-wider text-[#1E3A8A]">Workflow</span>
          <h2 className="text-3xl font-extrabold text-[#0B1F3A] mt-2">How NEXORA Works</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {[
            {
              step: '01',
              icon: FileText,
              title: 'Faculty Uploads Syllabus',
              desc: 'Academic syllabi, course outcomes, and lab documents are ingested securely.',
            },
            {
              step: '02',
              icon: Layers,
              title: 'AI Maps Industry Skills',
              desc: 'NEXORA maps university courses to standardized industry competencies and trends.',
            },
            {
              step: '03',
              icon: Target,
              title: 'Students Get Personalized Guidance',
              desc: 'Students receive tailored course, certification, exam, resume, and job recommendations.',
            },
            {
              step: '04',
              icon: Users,
              title: 'Faculty Reviews & Approves',
              desc: 'Faculty and management validate AI recommendations before any official curriculum change.',
            },
          ].map((item) => (
            <div key={item.step} className="card-surface p-6 relative">
              <div className="flex items-center justify-between mb-4">
                <span className="text-xs font-extrabold tracking-widest text-[#0F766E] bg-teal-50 px-2.5 py-1 rounded-lg">
                  STEP {item.step}
                </span>
                <item.icon className="h-5 w-5 text-[#1E3A8A]" />
              </div>
              <h3 className="text-base font-bold text-[#0B1F3A]">{item.title}</h3>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Statistics Strip (Clearly Marked Demo Data) */}
      <section className="bg-[#0B1F3A] text-white py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between flex-wrap gap-2 mb-8">
            <h2 className="text-xl font-bold">Platform Readiness Benchmarks</h2>
            <span className="text-xs font-semibold uppercase tracking-wider px-3 py-1 rounded-full bg-white/10 text-amber-300 border border-white/15">
              Sample Demo Data
            </span>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              { value: '12+', label: 'Mapped Syllabus & External Courses' },
              { value: '5', label: 'Specialized Orchestration Agents' },
              { value: '88%', label: 'Target Role Skill Traceability (Demo)' },
              { value: '100%', label: 'Human-in-the-Loop Curriculum Control' },
            ].map((stat) => (
              <div key={stat.label} className="rounded-2xl bg-white/5 border border-white/10 p-5">
                <div className="text-3xl font-extrabold text-teal-300">{stat.value}</div>
                <div className="text-sm text-slate-300 mt-1">{stat.label}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Testimonial / Quote Section */}
      <section className="py-16 max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="card-surface p-8 sm:p-10 text-center">
          <Quote className="h-8 w-8 text-[#0F766E] mx-auto mb-4" />
          <blockquote className="text-lg sm:text-xl font-medium text-[#0B1F3A] leading-relaxed">
            “NEXORA preserves foundational academic education across disciplines while giving
            students transparent, evidence-backed visibility into the exact skills, certifications,
            and projects needed for modern industry roles.”
          </blockquote>
          <div className="mt-5 text-sm font-semibold text-slate-800">
            Academic Curriculum Intelligence Initiative
          </div>
          <div className="text-xs text-slate-500">Higher Education &amp; Industry Alignment Council</div>
        </div>
      </section>

      {/* Contact Us Section */}
      <section id="contact" className="py-16 bg-white border-t border-slate-200/80">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 space-y-4">
            <span className="text-xs font-bold uppercase tracking-wider text-[#0F766E]">
              Institutional Support &amp; Inquiries
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0B1F3A]">
              Contact the NEXORA Team
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Need institutional onboarding, password/account access assistance, or want to report an issue before signing in? Send us a direct inquiry and receive a reference ticket code.
            </p>
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 text-xs text-slate-700">
              <div className="font-bold text-[#0B1F3A] flex items-center gap-2">
                <Mail className="h-4 w-4 text-[#0F766E]" /> Institutional Help Desk
              </div>
              <p>Already have a NEXORA account? Log in and use <strong>Feedback &amp; Support</strong> inside your portal sidebar to track ticket replies directly.</p>
            </div>
          </div>

          <form onSubmit={handleContactSubmit} className="lg:col-span-7 card-surface p-6 space-y-4 border border-slate-200">
            {contactSuccess && (
              <div className="p-3.5 rounded-xl bg-teal-50 border border-teal-200 text-xs font-semibold text-[#0F766E] flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{contactSuccess}</span>
              </div>
            )}
            {contactError && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800">
                {contactError}
              </div>
            )}

            {/* Honeypot input kept hidden from real users */}
            <input
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
              className="hidden"
              aria-hidden="true"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder="Dr. / Student Name"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Email Address</label>
                <input
                  type="email"
                  required
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="name@university.edu"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Institution / College (Optional)</label>
                <input
                  type="text"
                  value={contactInst}
                  onChange={(e) => setContactInst(e.target.value)}
                  placeholder="e.g. KITS University"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Inquiry Type</label>
                <select
                  value={contactCat}
                  onChange={(e) => setContactCat(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  {CONTACT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Subject</label>
              <input
                type="text"
                required
                minLength={3}
                value={contactSubject}
                onChange={(e) => setContactSubject(e.target.value)}
                placeholder="Brief summary of your request"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Message</label>
              <textarea
                rows={4}
                required
                minLength={10}
                value={contactMessage}
                onChange={(e) => setContactMessage(e.target.value)}
                placeholder="Share details so our support team can assist you..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={sendingContact}
              className="px-5 py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#1E3A8A] text-white text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-60 transition"
            >
              {sendingContact ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              {sendingContact ? 'Sending Inquiry...' : 'Send Message'}
            </button>
          </form>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-white border-t border-slate-200 py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 md:grid-cols-3 gap-8">
          <div className="space-y-3">
            <NexoraLogo />
            <p className="text-sm text-slate-600 max-w-sm">
              NEXORA is an Agentic AI platform connecting university curricula, student skill profiles,
              and industry requirements with faculty-governed transparency.
            </p>
          </div>
          <div>
            <h4 className="text-sm font-bold text-[#0B1F3A] mb-3">Quick Links</h4>
            <ul className="space-y-2 text-sm text-slate-600">
              <li><a href="#features" className="hover:text-[#0B1F3A]">Platform Features</a></li>
              <li><a href="#how-it-works" className="hover:text-[#0B1F3A]">How It Works</a></li>
              <li><a href="#contact" className="hover:text-[#0B1F3A]">Contact Us</a></li>
              <li><Link to="/login" className="hover:text-[#0B1F3A]">Institutional Login</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="text-sm font-bold text-[#0B1F3A] mb-3">Institutional Access</h4>
            <p className="text-sm text-slate-600">
              Student and faculty accounts are provisioned by your college administrator.
            </p>
            <a
              href="mailto:support@nexora-campus.edu"
              className="inline-block text-sm font-medium text-[#0F766E] hover:underline mt-2"
            >
              support@nexora-campus.edu
            </a>
          </div>
        </div>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-10 pt-6 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between text-xs text-slate-500 gap-2">
          <span>© {new Date().getFullYear()} NEXORA Platform. Phase 1 Academic Release.</span>
          <span>Images sourced from Unsplash with attribution.</span>
        </div>
      </footer>
    </div>
  );
};
