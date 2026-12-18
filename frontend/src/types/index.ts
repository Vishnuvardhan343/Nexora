export type UserRole = 'student' | 'faculty' | 'hod' | 'university' | 'admin';

export interface User {
  id: number;
  full_name: string;
  email: string;
  college_id: string;
  role: UserRole;
  department?: string | null;
  institution?: string | null;
  institution_id?: number | null;
  department_id?: number | null;
  must_change_password?: boolean;
  created_at: string;
}

export interface StudentSkillItem {
  skill_name: string;
  category: string;
  proficiency: number;
  source: string;
}

export interface StudentProfile {
  id: number;
  user_id: number;
  full_name: string;
  email: string;
  college_id: string;
  department?: string | null;
  phone: string;
  college: string;
  degree: string;
  branch: string;
  semester: number;
  graduation_year: number;
  target_role: string;
  bio: string;
  profile_completeness: number;
  skills: StudentSkillItem[];
}

export interface Course {
  id: number;
  title: string;
  provider: string;
  description: string;
  domain: string;
  level: string;
  duration: string;
  price_type: 'free' | 'paid';
  price: number;
  url: string;
  thumbnail_url: string;
  skills: string[];
  source_type: 'syllabus' | 'external';
  rating: number;
  match_score?: number;
  reason?: string;
}

export interface Certification {
  id: number;
  title: string;
  provider: string;
  skill_area: string;
  level: string;
  duration: string;
  price_type: 'free' | 'paid';
  price: number;
  url: string;
  badge_url: string;
  match_score?: number;
  reason?: string;
}

export interface ExamSummary {
  id: number;
  title: string;
  domain: string;
  duration_minutes: number;
  total_questions: number;
  difficulty: string;
  latest_score?: number | null;
  latest_attempt_id?: number | null;
}

export interface Question {
  id: number;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  skill_tag: string;
  question_format?: 'mcq' | 'code_trace' | 'ordering' | 'matching' | string;
  section_name?: string;
  marks?: number;
  code_snippet?: string;
  scrambled_steps?: string[];
  left_items?: string[];
  right_options?: string[];
  hints?: string[];
}

export interface ExamDetail {
  id: number;
  title: string;
  domain: string;
  duration_minutes: number;
  total_questions: number;
  difficulty: string;
  attempt_id?: number;
  mode?: 'exam' | 'practice' | string;
  blueprint_id?: number | null;
  questions: Question[];
}

export interface ExamReport {
  attempt_id: number;
  exam_id: number;
  exam_title: string;
  domain: string;
  score: number;
  completed_at?: string | null;
  report: {
    overall_score: number;
    correct_count: number;
    total_questions: number;
    skill_breakdown: { skill: string; score: number; correct: number; total: number }[];
    strengths: string[];
    weak_areas: string[];
    recommended_courses: { id: number; title: string; provider: string; source_type: string; level: string }[];
    recommended_certifications: { id: number; title: string; provider: string; price_type: string }[];
    next_steps: string[];
    question_review: {
      question_id: number;
      question_text: string;
      skill_tag: string;
      selected_option: string;
      correct_option: string;
      is_correct: boolean;
      explanation: string;
    }[];
  };
}

export interface ResumeContent {
  personal: {
    full_name?: string;
    email?: string;
    phone?: string;
    location?: string;
    linkedin?: string;
    github?: string;
    summary?: string;
  };
  education: { degree: string; institution: string; year: string; gpa?: string }[];
  skills: string[];
  projects: { title: string; tech_stack: string; description: string }[];
  certifications: { name: string; issuer: string; year: string }[];
  experience: { role: string; company: string; duration: string; description: string }[];
}

export interface ResumeData {
  id: number;
  target_role: string;
  content: ResumeContent;
  ats_score: number;
  keywords: {
    matched?: string[];
    missing?: string[];
    suggestions?: string[];
    breakdown?: {
      keywords: number;
      keywords_max: number;
      completeness: number;
      completeness_max: number;
      impact: number;
      impact_max: number;
    };
    jd_match_score?: number | null;
    missing_jd_keywords?: string[];
  };
  updated_at: string;
}

export interface JobRecommendation {
  id: number;
  title: string;
  company: string;
  location: string;
  employment_type: string;
  salary_range?: string | null;
  description: string;
  required_skills: string[];
  apply_url: string;
  posted_at: string;
  match_score: number;
  missing_skills: string[];
  soft_skills?: string[];
  hiring_rounds?: string[];
  communication_fit_score?: number;
  reason: string;
}

export interface DashboardSummary {
  student_name: string;
  college_id: string;
  target_role: string;
  profile_completeness: number;
  skill_readiness_score: number;
  skill_categories: { category: string; readiness: number }[];
  skill_gaps: string[];
  recommended_courses: Course[];
  upcoming_exams: ExamSummary[];
  top_jobs: JobRecommendation[];
  recent_attempts: {
    attempt_id: number;
    exam_id: number;
    exam_title: string;
    score: number;
    completed_at: string | null;
  }[];
}
