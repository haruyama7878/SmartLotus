"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { Assignment } from "@/lib/assignment-data";
import { smartLotusApi, type ClassroomInvitation } from "@/lib/api";
import type { Classroom } from "@/lib/student-data";
import { Icon } from "./icons";

type ClassFilterTab = "all" | "pending" | "completed" | "favorites";
type ExamFilterTab = "all" | "pending" | "completed" | "adaptive";

type ClassMembersPayload = {
  classInfo: {
    name: string;
    grade: string;
    code: string;
    schoolName: string;
    schoolCode: string;
    totalStudents: number;
  };
  students: Array<{
    id: string;
    studentCode?: string;
    name: string;
    avatar: string;
    avatarUrl?: string;
    lotusPoints?: number;
    currentStreak?: number;
    lastActive?: string;
  }>;
  teachers: Array<{
    id: string;
    name: string;
    avatar: string;
    avatarUrl?: string;
    phone: string;
    email: string;
  }>;
  otherClasses: Array<{ name: string; code: string; grade: string }>;
};

interface EnrichedClassroom {
  classroom: Classroom;
  code: string;
  schoolCode: string;
  teacherName: string;
  teacherInitials: string;
  description: string;
  studentCount: number;
  assignments: Assignment[];
  pendingCount: number;
  completedCount: number;
  totalMinutes: number;
  progress: number;
  isCompleted: boolean;
  matchesPrimaryRoster: boolean;
}

const AVATAR_GRADIENTS = [
  "from-violet-600 to-indigo-600",
  "from-purple-600 to-fuchsia-600",
  "from-blue-600 to-cyan-600",
  "from-emerald-600 to-teal-600",
  "from-rose-600 to-pink-600",
  "from-amber-500 to-orange-600",
];

const LMS_FAVORITES_KEY = "smart-lotus-lms-favorites";
const LMS_RATINGS_KEY = "smart-lotus-lms-ratings";
const LMS_QUESTIONS_KEY = "smart-lotus-lms-questions";

function avatarGradientFor(id: string) {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return AVATAR_GRADIENTS[hash % AVATAR_GRADIENTS.length];
}

function getInitials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(-2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "GV"
  );
}

function getCardHeaderGradient(color?: string, subject?: string) {
  switch (color) {
    case "blue":
      return "from-blue-600 via-blue-600 to-indigo-700";
    case "teal":
    case "green":
      return "from-emerald-600 via-teal-600 to-cyan-700";
    case "pink":
      return "from-rose-500 via-pink-600 to-fuchsia-700";
    case "amber":
      return "from-amber-500 via-orange-500 to-rose-500";
    default: {
      const s = (subject || "").toLowerCase();
      if (s.includes("anh")) return "from-sky-500 via-blue-600 to-indigo-600";
      if (s.includes("việt")) return "from-rose-500 via-pink-600 to-purple-600";
      if (s.includes("nâng cao")) return "from-emerald-600 via-teal-600 to-indigo-700";
      return "from-violet-600 via-purple-600 to-indigo-700";
    }
  }
}

function formatDateTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

async function fetchClassroomBundle() {
  const [classRes, assignRes, codeRes, inviteRes] = await Promise.allSettled([
    smartLotusApi.getClassrooms(),
    smartLotusApi.getAssignments(),
    smartLotusApi.getStudentCode(),
    smartLotusApi.getClassroomInvitations(),
  ]);

  return { classRes, assignRes, codeRes, inviteRes };
}

export default function StudentClassrooms({
  onStartAssignment,
}: {
  onStartAssignment: (assignment: Assignment) => void;
}) {
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [invitations, setInvitations] = useState<ClassroomInvitation[]>([]);
  const [studentCode, setStudentCode] = useState("");
  const [classMembers, setClassMembers] = useState<ClassMembersPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [copiedId, setCopiedId] = useState(false);

  const [search, setSearch] = useState("");
  const [activeFilter, setActiveFilter] = useState<ClassFilterTab>("all");
  const [viewMode, setViewMode] = useState<"grid" | "compact">("grid");
  const [examFilter, setExamFilter] = useState<ExamFilterTab>("all");
  const [scheduleDisplay, setScheduleDisplay] = useState<"agenda" | "calendar">("agenda");
  const [scheduleDate, setScheduleDate] = useState<Date>(() => new Date());

  const [isCodeModalOpen, setIsCodeModalOpen] = useState(false);
  const [joinCode, setJoinCode] = useState("");
  const [joinError, setJoinError] = useState("");
  const [joining, setJoining] = useState(false);

  const [detailClassId, setDetailClassId] = useState<string | null>(null);
  const [detailModalTab, setDetailModalTab] = useState<"assignments" | "overview" | "members" | "qa">(
    "assignments"
  );
  const [questionInput, setQuestionInput] = useState("");
  const [certificateClassId, setCertificateClassId] = useState<string | null>(null);

  const [favorites, setFavorites] = useState<string[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      return JSON.parse(window.localStorage.getItem(LMS_FAVORITES_KEY) || "[]") as string[];
    } catch {
      return [];
    }
  });
  const [ratingsByClass, setRatingsByClass] = useState<Record<string, number>>(() => {
    if (typeof window === "undefined") return {};
    try {
      return JSON.parse(window.localStorage.getItem(LMS_RATINGS_KEY) || "{}") as Record<string, number>;
    } catch {
      return {};
    }
  });
  const [questionsByClass, setQuestionsByClass] = useState<Record<string, string[]>>(() => {
    if (typeof window === "undefined") return {};
    try {
      return JSON.parse(window.localStorage.getItem(LMS_QUESTIONS_KEY) || "{}") as Record<
        string,
        string[]
      >;
    } catch {
      return {};
    }
  });

  function applyBundle(bundle: {
    classRes: PromiseSettledResult<{ classrooms: Classroom[] }>;
    assignRes: PromiseSettledResult<{ assignments: Assignment[] }>;
    codeRes: PromiseSettledResult<{ studentCode: string }>;
    inviteRes: PromiseSettledResult<{ invitations: ClassroomInvitation[] }>;
  }) {
    if (bundle.classRes.status === "fulfilled") {
      setClassrooms(bundle.classRes.value.classrooms);
      setError("");
    } else {
      setError(
        bundle.classRes.reason instanceof Error
          ? bundle.classRes.reason.message
          : "Không thể tải danh sách lớp học"
      );
    }

    if (bundle.assignRes.status === "fulfilled") {
      setAssignments(bundle.assignRes.value.assignments);
    }

    if (bundle.codeRes.status === "fulfilled") {
      setStudentCode(bundle.codeRes.value.studentCode);
    } else {
      setStudentCode("");
    }

    if (bundle.inviteRes.status === "fulfilled") {
      setInvitations(bundle.inviteRes.value.invitations);
    }
  }

  async function refreshAll() {
    setError("");
    const bundle = await fetchClassroomBundle();
    applyBundle(bundle);
    void smartLotusApi.getClassMembers().then(setClassMembers).catch(() => undefined);
    setLoading(false);
  }

  useEffect(() => {
    let cancelled = false;
    void fetchClassroomBundle().then((bundle) => {
      if (cancelled) return;
      applyBundle(bundle);
      void smartLotusApi
        .getClassMembers()
        .then((res) => {
          if (!cancelled) setClassMembers(res);
        })
        .catch(() => undefined);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(LMS_FAVORITES_KEY, JSON.stringify(favorites));
    } catch {
      // ignore storage errors
    }
  }, [favorites]);

  useEffect(() => {
    try {
      window.localStorage.setItem(LMS_RATINGS_KEY, JSON.stringify(ratingsByClass));
    } catch {
      // ignore storage errors
    }
  }, [ratingsByClass]);

  useEffect(() => {
    try {
      window.localStorage.setItem(LMS_QUESTIONS_KEY, JSON.stringify(questionsByClass));
    } catch {
      // ignore storage errors
    }
  }, [questionsByClass]);

  async function copyStudentCode() {
    if (!studentCode) return;
    try {
      await navigator.clipboard.writeText(studentCode);
      setCopiedId(true);
      setNotice("Đã sao chép mã ID học sinh. Hãy gửi mã này cho giáo viên để được mời vào lớp.");
      setTimeout(() => setCopiedId(false), 2000);
    } catch {
      setError("Không thể sao chép tự động. Hãy chọn và sao chép mã ID hiển thị.");
    }
  }

  async function handleJoinByCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleaned = joinCode.trim().toUpperCase();
    if (!cleaned) {
      setJoinError("Vui lòng nhập mã lớp do giáo viên cung cấp.");
      return;
    }
    setJoining(true);
    setJoinError("");
    setError("");
    try {
      const res = await smartLotusApi.joinClassroom(cleaned);
      setJoinCode("");
      setIsCodeModalOpen(false);
      setLoading(true);
      await refreshAll();
      setNotice(`Đã tham gia lớp ${res.classroom.name} thành công!`);
    } catch (err: unknown) {
      setJoinError(err instanceof Error ? err.message : "Không tìm thấy mã lớp hợp lệ");
    } finally {
      setJoining(false);
    }
  }

  async function respondToInvite(invitation: ClassroomInvitation, decision: "accepted" | "declined") {
    setError("");
    try {
      await smartLotusApi.respondToClassroomInvitation(invitation.id, decision);
      setInvitations((current) => current.filter((item) => item.id !== invitation.id));
      if (decision === "accepted") {
        setLoading(true);
        await refreshAll();
        setNotice(`Đã tham gia lớp ${invitation.classroomName}.`);
      }
    } catch (responseError) {
      setError(responseError instanceof Error ? responseError.message : "Không thể phản hồi lời mời");
    }
  }

  function toggleFavorite(classId: string) {
    setFavorites((prev) =>
      prev.includes(classId) ? prev.filter((item) => item !== classId) : [...prev, classId]
    );
  }

  const enrichedClasses = useMemo<EnrichedClassroom[]>(() => {
    const assignmentsByClass = new Map<string, Assignment[]>();
    for (const assignment of assignments) {
      const key = assignment.classroomId ?? "";
      const list = assignmentsByClass.get(key) ?? [];
      list.push(assignment);
      assignmentsByClass.set(key, list);
    }

    return classrooms.map((classroom) => {
      const matchesPrimaryRoster = Boolean(
        classMembers &&
          ((classroom.classCode && classroom.classCode === classMembers.classInfo?.code) ||
            classroom.label === classMembers.classInfo?.name ||
            classroom.name === `Lớp ${classMembers.classInfo?.name}`)
      );
      const schoolCode =
        classroom.schoolCode || (matchesPrimaryRoster ? classMembers?.classInfo?.schoolCode : "") || "";
      const code =
        classroom.classCode ||
        classroom.joinCode ||
        (matchesPrimaryRoster ? classMembers?.classInfo?.code : "") ||
        classroom.label ||
        "";
      const studentCount = matchesPrimaryRoster
        ? classMembers?.students?.length ?? classroom.studentCount ?? 0
        : classroom.studentCount ?? 0;
      const classAssignments = assignmentsByClass.get(classroom.id) ?? [];
      const completedCount = classAssignments.filter((item) => Boolean(item.submission)).length;
      const pendingCount = classAssignments.length - completedCount;
      const totalMinutes = classAssignments.reduce((sum, item) => sum + (item.durationMinutes || 15), 0);
      const progress =
        classAssignments.length > 0
          ? Math.round((completedCount / classAssignments.length) * 100)
          : 0;
      const teacherName = classroom.teacherName || "Giáo viên bộ môn";

      return {
        classroom,
        code,
        schoolCode,
        teacherName,
        teacherInitials: getInitials(teacherName),
        description:
          classroom.description?.trim() ||
          "Lớp học đồng hành cùng chương trình Toán tư duy & bài tập Smart Lotus.",
        studentCount,
        assignments: classAssignments,
        pendingCount,
        completedCount,
        totalMinutes,
        progress,
        isCompleted: classAssignments.length > 0 && pendingCount === 0,
        matchesPrimaryRoster,
      };
    });
  }, [assignments, classMembers, classrooms]);

  const totalPendingAssignments = useMemo(
    () => enrichedClasses.reduce((sum, item) => sum + item.pendingCount, 0),
    [enrichedClasses]
  );

  const pendingClassesCount = useMemo(
    () => enrichedClasses.filter((item) => item.pendingCount > 0).length,
    [enrichedClasses]
  );

  const completedClassesCount = useMemo(
    () => enrichedClasses.filter((item) => item.isCompleted).length,
    [enrichedClasses]
  );

  const favoritesCount = useMemo(
    () => enrichedClasses.filter((item) => favorites.includes(item.classroom.id)).length,
    [enrichedClasses, favorites]
  );

  const filteredClasses = useMemo(() => {
    const query = search.trim().toLowerCase();
    return enrichedClasses.filter((item) => {
      if (activeFilter === "pending" && item.pendingCount === 0) return false;
      if (activeFilter === "completed" && !item.isCompleted) return false;
      if (activeFilter === "favorites" && !favorites.includes(item.classroom.id)) return false;

      if (!query) return true;
      return (
        item.classroom.name.toLowerCase().includes(query) ||
        item.classroom.subject.toLowerCase().includes(query) ||
        item.teacherName.toLowerCase().includes(query) ||
        item.description.toLowerCase().includes(query) ||
        item.code.toLowerCase().includes(query)
      );
    });
  }, [activeFilter, enrichedClasses, favorites, search]);

  const filteredExams = useMemo(() => {
    const query = search.trim().toLowerCase();
    return assignments.filter((item) => {
      if (examFilter === "pending" && item.submission) return false;
      if (examFilter === "completed" && !item.submission) return false;
      if (examFilter === "adaptive" && !item.isAdaptive) return false;
      if (!query) return true;
      return (
        item.title.toLowerCase().includes(query) ||
        (item.topic || "").toLowerCase().includes(query) ||
        (item.classroom?.name || "").toLowerCase().includes(query)
      );
    });
  }, [assignments, examFilter, search]);

  const weekStart = useMemo(() => {
    const start = new Date(scheduleDate);
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - start.getDay());
    return start;
  }, [scheduleDate]);

  const weekDays = useMemo(() => {
    const names = ["CN", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"];
    return names.map((label, offset) => {
      const day = new Date(weekStart);
      day.setDate(weekStart.getDate() + offset);
      const dayAssignments = assignments.filter((a) => {
        const due = new Date(a.dueDate);
        return (
          due.getFullYear() === day.getFullYear() &&
          due.getMonth() === day.getMonth() &&
          due.getDate() === day.getDate()
        );
      });
      return { label, day, assignments: dayAssignments };
    });
  }, [assignments, weekStart]);

  const dateRangeLabel = useMemo(() => {
    const end = new Date(weekStart);
    end.setDate(weekStart.getDate() + 6);
    if (weekStart.getMonth() !== end.getMonth()) {
      return `${weekStart.getDate()} thg ${weekStart.getMonth() + 1} – ${end.getDate()} thg ${end.getMonth() + 1}, ${end.getFullYear()}`;
    }
    return `${weekStart.getDate()} – ${end.getDate()} thg ${weekStart.getMonth() + 1}, ${weekStart.getFullYear()}`;
  }, [weekStart]);

  const detailClass = useMemo(
    () => enrichedClasses.find((item) => item.classroom.id === detailClassId) ?? null,
    [detailClassId, enrichedClasses]
  );

  const certificateClass = useMemo(
    () => enrichedClasses.find((item) => item.classroom.id === certificateClassId) ?? null,
    [certificateClassId, enrichedClasses]
  );

  function openClassDetail(classId: string, tab: "assignments" | "overview" | "members" | "qa" = "assignments") {
    setDetailClassId(classId);
    setDetailModalTab(tab);
  }

  function handleQuestionSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!detailClass || !questionInput.trim()) return;
    const cid = detailClass.classroom.id;
    setQuestionsByClass((prev) => ({
      ...prev,
      [cid]: [...(prev[cid] ?? []), questionInput.trim()],
    }));
    setQuestionInput("");
  }

  const filterPills: Array<{ id: ClassFilterTab; label: string; count: number; icon: "sparkles" | "clock" | "check" | "heart" }> = [
    { id: "all", label: "Tất cả lớp", count: enrichedClasses.length, icon: "sparkles" },
    { id: "pending", label: "Cần làm bài", count: pendingClassesCount, icon: "clock" },
    { id: "completed", label: "Đã hoàn thành", count: completedClassesCount, icon: "check" },
    { id: "favorites", label: "Yêu thích", count: favoritesCount, icon: "heart" },
  ];

  return (
    <div className="space-y-6">
      {/* Bold Bento Hero Banner */}
      <section className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-[#5b21b6] via-[#6d28d9] to-[#9333ea] p-6 sm:p-8 text-white shadow-[0_20px_50px_-14px_rgba(109,40,217,0.45)]">
        <div className="pointer-events-none absolute -right-14 -top-16 h-72 w-72 rounded-full bg-fuchsia-400/25 blur-3xl" />
        <div className="pointer-events-none absolute left-1/3 -bottom-24 h-64 w-64 rounded-full bg-indigo-400/25 blur-3xl" />
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.08]"
          style={{
            backgroundImage: "radial-gradient(circle at 1px 1px, #ffffff 1px, transparent 0)",
            backgroundSize: "24px 24px",
          }}
        />

        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-7 space-y-3.5">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3.5 py-1.5 text-[11px] font-extrabold uppercase tracking-wider backdrop-blur-md border border-white/25 text-violet-100">
              <Icon name="school" size={14} className="text-amber-300" />
              <span>Không gian lớp học của bạn</span>
            </div>

            <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-white leading-tight">
              Lớp học &amp; Bài tập
            </h1>

            <p className="text-sm sm:text-[15px] text-violet-100/90 leading-relaxed max-w-xl">
              Quản lý toàn bộ lớp học, hoàn thành bài tập đúng hạn, theo dõi tiến độ từng môn và kết nối trực tiếp với giáo viên.
            </p>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setJoinError("");
                  setIsCodeModalOpen(true);
                }}
                className="inline-flex items-center gap-2 rounded-2xl bg-white px-5 py-3 text-xs sm:text-sm font-extrabold text-violet-700 shadow-lg transition-all hover:-translate-y-0.5 hover:bg-violet-50 cursor-pointer"
              >
                <Icon name="key" size={16} />
                <span>Nhập mã tham gia lớp</span>
              </button>

              <button
                type="button"
                disabled={!studentCode}
                onClick={() => void copyStudentCode()}
                className="inline-flex items-center gap-2 rounded-2xl bg-white/15 px-4 py-3 text-xs font-bold text-white backdrop-blur-md border border-white/25 transition-all hover:bg-white/25 cursor-pointer disabled:opacity-60"
              >
                <Icon name={copiedId ? "check" : "copy"} size={15} />
                <span>
                  {copiedId
                    ? "Đã sao chép Mã ID"
                    : studentCode
                      ? `Mã ID: ${studentCode}`
                      : loading
                        ? "Đang tải mã ID..."
                        : "Chưa có mã ID"}
                </span>
              </button>
            </div>
          </div>

          {/* Right Frosted Bento KPI Grid */}
          <div className="lg:col-span-5 grid grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => setActiveFilter("all")}
              className="rounded-2xl bg-white/14 backdrop-blur-xl border border-white/25 p-4 text-left hover:bg-white/20 transition-all cursor-pointer"
            >
              <div className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center mb-2.5">
                <Icon name="book" size={16} className="text-emerald-300" />
              </div>
              <div className="text-2xl font-black text-white">{enrichedClasses.length}</div>
              <div className="text-[11px] font-semibold text-violet-100/85 mt-0.5">Lớp đang học</div>
            </button>

            <button
              type="button"
              onClick={() => setActiveFilter((prev) => (prev === "pending" ? "all" : "pending"))}
              className="rounded-2xl bg-white/14 backdrop-blur-xl border border-white/25 p-4 text-left hover:bg-white/20 transition-all cursor-pointer"
            >
              <div className="w-8 h-8 rounded-xl bg-amber-400/25 flex items-center justify-center mb-2.5">
                <Icon name="target" size={16} className="text-amber-200" />
              </div>
              <div className="text-2xl font-black text-white">{totalPendingAssignments}</div>
              <div className="text-[11px] font-semibold text-violet-100/85 mt-0.5">Bài cần làm</div>
            </button>

            <button
              type="button"
              onClick={() => setActiveFilter((prev) => (prev === "completed" ? "all" : "completed"))}
              className="rounded-2xl bg-white/14 backdrop-blur-xl border border-white/25 p-4 text-left hover:bg-white/20 transition-all cursor-pointer"
            >
              <div className="w-8 h-8 rounded-xl bg-sky-400/25 flex items-center justify-center mb-2.5">
                <Icon name="award" size={16} className="text-sky-200" />
              </div>
              <div className="text-2xl font-black text-white">{completedClassesCount}</div>
              <div className="text-[11px] font-semibold text-violet-100/85 mt-0.5">Hoàn thành</div>
            </button>
          </div>
        </div>
      </section>

      {/* Invitations */}
      {invitations.map((invitation) => (
        <section
          className="rounded-3xl border border-violet-200 bg-gradient-to-r from-white via-violet-50/50 to-fuchsia-50/40 px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm"
          key={invitation.id}
          role="alert"
          aria-live="polite"
        >
          <div className="flex items-start sm:items-center gap-3.5 min-w-0">
            <span className="w-11 h-11 rounded-2xl bg-gradient-to-br from-violet-600 to-indigo-600 text-white flex items-center justify-center shrink-0 shadow-sm">
              <Icon name="bell" size={18} />
            </span>
            <div className="min-w-0">
              <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-violet-600">
                Lời mời vào lớp mới
              </div>
              <div className="text-sm font-bold text-slate-900">
                {invitation.teacherName} mời bạn vào {invitation.classroomName} ({invitation.classroomLabel})
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Môn {invitation.subject}. Chấp nhận để xem lớp và các bài tập được giao.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-bold hover:bg-slate-50 cursor-pointer"
              onClick={() => void respondToInvite(invitation, "declined")}
            >
              Từ chối
            </button>
            <button
              type="button"
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white text-xs font-bold shadow-sm cursor-pointer"
              onClick={() => void respondToInvite(invitation, "accepted")}
            >
              Chấp nhận
            </button>
          </div>
        </section>
      ))}

      {error && (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700"
          role="alert"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void refreshAll();
            }}
            className="rounded-xl bg-white px-3 py-1.5 text-rose-700 border border-rose-200 hover:bg-rose-100 cursor-pointer"
          >
            Thử lại
          </button>
        </div>
      )}

      {notice && (
        <p
          className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-700"
          role="status"
        >
          {notice}
        </p>
      )}

      {/* Floating Command Toolbar */}
      <section className="rounded-3xl bg-white border border-violet-100/90 shadow-[0_10px_30px_-10px_rgba(109,40,217,0.08)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center justify-between">
          <div className="relative flex-1">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4 text-violet-500">
              <Icon name="search" size={18} />
            </div>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm theo tên lớp học, giáo viên, môn học hoặc mã lớp..."
              className="w-full rounded-2xl border border-slate-200 bg-slate-50/70 py-3 pl-11 pr-10 text-sm font-medium text-slate-800 placeholder-slate-400 transition-all focus:bg-white focus:border-violet-500 focus:outline-none focus:ring-4 focus:ring-violet-500/10"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute inset-y-0 right-0 flex items-center pr-3.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                aria-label="Xóa từ khóa tìm kiếm"
              >
                <Icon name="close" size={16} />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <div className="inline-flex rounded-2xl border border-slate-200 bg-slate-50 p-1">
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                  viewMode === "grid"
                    ? "bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <Icon name="grid" size={14} />
                <span>Thẻ nổi bật</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("compact")}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                  viewMode === "compact"
                    ? "bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <Icon name="list" size={14} />
                <span>Thu gọn</span>
              </button>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          {filterPills.map((pill) => {
            const isActive = activeFilter === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => setActiveFilter(pill.id)}
                className={`flex items-center gap-1.5 whitespace-nowrap rounded-2xl px-4 py-2 text-xs font-bold transition-all cursor-pointer ${
                  isActive
                    ? "bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-md shadow-violet-200"
                    : "bg-slate-50 text-slate-600 border border-slate-200/80 hover:bg-violet-50 hover:text-violet-700 hover:border-violet-200"
                }`}
              >
                <Icon
                  name={pill.icon}
                  size={14}
                  className={isActive ? "text-white" : "text-violet-500"}
                />
                <span>{pill.label}</span>
                <span
                  className={`ml-0.5 rounded-full px-2 py-0.5 text-[10.5px] font-extrabold ${
                    isActive ? "bg-white/20 text-white" : "bg-white text-slate-700 border border-slate-200"
                  }`}
                >
                  {pill.count}
                </span>
              </button>
            );
          })}

          <div className="ml-auto hidden text-xs font-medium text-slate-400 md:block shrink-0 pl-2">
            Hiển thị <span className="font-bold text-violet-700">{filteredClasses.length}</span> lớp học
          </div>
        </div>
      </section>

      {/* Classroom Cards Section */}
      {loading ? (
        <div className="rounded-3xl border border-slate-200/80 bg-white px-6 py-14 text-center text-slate-500">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-100 text-violet-600">
            <Icon name="sparkles" size={22} />
          </div>
          <p className="text-sm font-semibold">Đang tải danh sách lớp học và bài tập...</p>
        </div>
      ) : enrichedClasses.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-slate-300 bg-white p-12 text-center shadow-xs">
          <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-violet-50 text-violet-500 mb-4">
            <Icon name="school" size={30} />
          </div>
          <h3 className="text-lg font-bold text-slate-800 mb-1">Bạn chưa tham gia lớp học nào</h3>
          <p className="max-w-md text-xs sm:text-sm text-slate-500 mb-5 leading-relaxed">
            Nhập mã lớp mà giáo viên cung cấp hoặc sao chép Mã ID học sinh để được thầy cô mời vào lớp nhé!
          </p>
          <button
            type="button"
            onClick={() => setIsCodeModalOpen(true)}
            className="flex items-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:from-violet-700 hover:to-indigo-700 cursor-pointer"
          >
            <Icon name="key" size={15} />
            <span>Nhập mã tham gia lớp</span>
          </button>
        </div>
      ) : filteredClasses.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-slate-300 bg-white p-12 text-center shadow-xs">
          <h3 className="text-base font-bold text-slate-800 mb-1">Không tìm thấy lớp học phù hợp</h3>
          <p className="text-xs sm:text-sm text-slate-500 mb-4">
            Thử xóa bộ lọc hoặc nhập từ khóa tìm kiếm khác nhé.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearch("");
              setActiveFilter("all");
            }}
            className="rounded-2xl bg-violet-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-violet-700 cursor-pointer"
          >
            Xem tất cả lớp học
          </button>
        </div>
      ) : viewMode === "compact" ? (
        <div className="space-y-3">
          {filteredClasses.map((item) => {
            const firstPending = item.assignments.find((a) => !a.submission && a.questions?.length);
            const isFav = favorites.includes(item.classroom.id);
            return (
              <article
                key={item.classroom.id}
                className="flex flex-col md:flex-row md:items-center justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs hover:border-violet-300 hover:shadow-md transition-all"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <div
                    onClick={() => openClassDetail(item.classroom.id)}
                    className={`w-14 h-14 rounded-2xl bg-gradient-to-br ${getCardHeaderGradient(
                      item.classroom.color,
                      item.classroom.subject
                    )} text-white font-black text-base flex items-center justify-center shrink-0 cursor-pointer shadow-sm`}
                  >
                    {item.classroom.label || item.classroom.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3
                        onClick={() => openClassDetail(item.classroom.id)}
                        className="text-base font-extrabold text-slate-900 hover:text-violet-700 cursor-pointer truncate"
                      >
                        {item.classroom.name}
                      </h3>
                      <span className="rounded-lg bg-violet-50 border border-violet-200 px-2 py-0.5 text-[11px] font-bold text-violet-700">
                        {item.classroom.subject || "Toán"}
                      </span>
                      {item.code && (
                        <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-mono font-semibold text-slate-600">
                          {item.code}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-3">
                      <span className="font-semibold text-slate-700">GV: {item.teacherName}</span>
                      <span>•</span>
                      <span>{item.studentCount} học sinh</span>
                      <span>•</span>
                      <span>
                        Tiến độ: <b className="text-violet-700">{item.progress}%</b> ({item.completedCount}/{item.assignments.length} bài)
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => toggleFavorite(item.classroom.id)}
                    className={`h-9 w-9 rounded-xl border flex items-center justify-center cursor-pointer ${
                      isFav
                        ? "border-rose-200 bg-rose-50 text-rose-500"
                        : "border-slate-200 bg-white text-slate-400 hover:text-rose-500"
                    }`}
                    aria-label="Yêu thích"
                  >
                    <Icon name="heart" size={15} fill={isFav ? "currentColor" : "none"} />
                  </button>
                  {firstPending ? (
                    <button
                      type="button"
                      onClick={() => onStartAssignment(firstPending)}
                      className="rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:from-violet-700 hover:to-indigo-700 cursor-pointer"
                    >
                      Làm bài ({item.pendingCount})
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => openClassDetail(item.classroom.id)}
                    className="rounded-xl border border-violet-200 bg-violet-50 px-3.5 py-2 text-xs font-bold text-violet-700 hover:bg-violet-100 cursor-pointer"
                  >
                    Chi tiết
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6 items-stretch">
          {filteredClasses.map((item) => {
            const {
              classroom,
              code,
              teacherName,
              teacherInitials,
              description,
              studentCount,
              assignments: classAssignments,
              pendingCount,
              completedCount,
              progress,
              isCompleted,
            } = item;
            const isFav = favorites.includes(classroom.id);
            const firstPending = classAssignments.find((a) => !a.submission && a.questions?.length);
            const headerGrad = getCardHeaderGradient(classroom.color, classroom.subject);

            return (
              <article
                key={classroom.id}
                className="group flex flex-col justify-between overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-[0_8px_28px_-8px_rgba(32,32,56,0.08)] hover:-translate-y-1.5 hover:border-violet-300 hover:shadow-[0_20px_40px_-12px_rgba(109,40,217,0.2)] transition-all duration-300"
              >
                <div>
                  {/* Bold Colored Top Header Band */}
                  <div
                    onClick={() => openClassDetail(classroom.id)}
                    className={`relative cursor-pointer bg-gradient-to-br ${headerGrad} px-5 pt-5 pb-8 text-white overflow-hidden`}
                  >
                    <div className="pointer-events-none absolute -right-8 -top-10 h-32 w-32 rounded-full bg-white/15 transition-transform duration-500 group-hover:scale-110" />
                    <div className="pointer-events-none absolute right-10 -bottom-10 h-20 w-20 rounded-full bg-white/10" />

                    <div className="relative z-10 flex items-center justify-between gap-2 mb-4">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 backdrop-blur-md border border-white/25 px-3 py-1 text-[11px] font-bold">
                        <Icon name="book" size={12} />
                        <span>{classroom.subject || "Toán"}</span>
                      </span>

                      <div className="flex items-center gap-1.5">
                        {pendingCount > 0 ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[11px] font-extrabold text-violet-700 shadow-xs">
                            <span className="h-1.5 w-1.5 rounded-full bg-rose-500 animate-pulse" />
                            {pendingCount} bài cần làm
                          </span>
                        ) : isCompleted ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/25 border border-emerald-200/40 px-2.5 py-1 text-[11px] font-bold text-white">
                            <Icon name="check" size={12} />
                            Hoàn thành
                          </span>
                        ) : code ? (
                          <span className="rounded-full bg-black/20 px-2.5 py-1 text-[11px] font-mono font-semibold text-white/95">
                            {code}
                          </span>
                        ) : null}

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleFavorite(classroom.id);
                          }}
                          aria-label={isFav ? "Bỏ yêu thích" : "Yêu thích"}
                          className={`flex h-7 w-7 items-center justify-center rounded-full border backdrop-blur-md transition-colors cursor-pointer ${
                            isFav
                              ? "bg-white text-rose-500 border-white"
                              : "bg-white/15 text-white border-white/25 hover:bg-white/30"
                          }`}
                        >
                          <Icon name="heart" size={13} fill={isFav ? "currentColor" : "none"} />
                        </button>
                      </div>
                    </div>

                    <h3 className="relative z-10 text-xl font-extrabold leading-snug tracking-tight text-white line-clamp-2 min-h-[52px] flex items-end">
                      {classroom.name}
                    </h3>
                  </div>

                  {/* Overlapping Teacher Pill */}
                  <div className="px-5 -mt-5 relative z-20">
                    <div className="flex items-center justify-between gap-2 rounded-2xl bg-white border border-slate-100 shadow-md px-3.5 py-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br ${avatarGradientFor(
                            classroom.id
                          )} text-xs font-extrabold text-white shrink-0 shadow-xs`}
                        >
                          {teacherInitials}
                        </div>
                        <div className="min-w-0">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            Giáo viên
                          </div>
                          <div className="text-xs font-bold text-slate-800 truncate">{teacherName}</div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => openClassDetail(classroom.id)}
                        className="rounded-xl bg-violet-50 px-2.5 py-1.5 text-[11px] font-bold text-violet-700 hover:bg-violet-100 cursor-pointer shrink-0"
                      >
                        Chi tiết
                      </button>
                    </div>
                  </div>

                  {/* Body */}
                  <div className="px-5 pt-4 pb-5 space-y-4">
                    <p className="text-[13px] text-slate-500 leading-relaxed line-clamp-2 min-h-[40px]">
                      {description}
                    </p>

                    {/* 2 Bento Mini Metrics */}
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="rounded-2xl bg-slate-50 border border-slate-100 px-3 py-2.5">
                        <div className="text-[10.5px] font-semibold text-slate-400">Sĩ số lớp</div>
                        <div className="text-sm font-extrabold text-slate-800 mt-0.5 flex items-center gap-1.5">
                          <Icon name="users" size={14} className="text-violet-500" />
                          <span>{studentCount} học sinh</span>
                        </div>
                      </div>

                      <div className="rounded-2xl bg-violet-50/60 border border-violet-100 px-3 py-2.5">
                        <div className="text-[10.5px] font-semibold text-violet-500">Tiến độ bài tập</div>
                        <div className="text-sm font-extrabold text-violet-900 mt-0.5">
                          {completedCount}/{classAssignments.length} bài ({progress}%)
                        </div>
                      </div>
                    </div>

                    {/* Progress bar */}
                    <div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            isCompleted
                              ? "bg-gradient-to-r from-emerald-500 to-teal-500"
                              : "bg-gradient-to-r from-violet-600 to-indigo-500"
                          }`}
                          style={{ width: `${Math.max(progress, classAssignments.length > 0 ? 8 : 0)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Action Dock */}
                <div className="px-5 pb-5 pt-1 flex items-center gap-2">
                  {firstPending ? (
                    <button
                      type="button"
                      onClick={() => onStartAssignment(firstPending)}
                      className="flex-1 flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 py-3 px-4 text-xs font-bold text-white shadow-md shadow-violet-200 transition-all hover:from-violet-700 hover:to-indigo-700 active:scale-95 cursor-pointer"
                    >
                      <Icon name="play" size={14} />
                      <span>Làm bài ngay ({firstPending.title})</span>
                    </button>
                  ) : isCompleted ? (
                    <>
                      <button
                        type="button"
                        onClick={() => openClassDetail(classroom.id)}
                        className="flex-1 flex items-center justify-center gap-1.5 rounded-2xl bg-emerald-100/90 hover:bg-emerald-200/80 py-3 px-4 text-xs font-bold text-emerald-800 transition-colors cursor-pointer"
                      >
                        <Icon name="check" size={14} />
                        <span>Đã hoàn thành lớp</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setCertificateClassId(classroom.id)}
                        className="flex h-10 w-10 items-center justify-center rounded-2xl border border-emerald-200 bg-white text-emerald-700 hover:bg-emerald-50 cursor-pointer shrink-0"
                        title="Nhận chứng chỉ"
                      >
                        <Icon name="award" size={16} />
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openClassDetail(classroom.id)}
                      className="flex w-full items-center justify-center gap-2 rounded-2xl border border-violet-200 bg-violet-50/70 hover:bg-violet-100 py-3 px-4 text-xs font-bold text-violet-700 transition-colors cursor-pointer"
                    >
                      <Icon name="eye" size={15} />
                      <span>Vào xem chi tiết lớp</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Assignments & Schedule Bento Row */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 overflow-hidden rounded-[28px] border border-slate-200/90 bg-white shadow-[0_10px_30px_-10px_rgba(32,32,56,0.06)]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-slate-50/80 via-violet-50/40 to-white px-5 py-4 sm:px-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-600 to-indigo-600 text-white shadow-xs">
                <Icon name="target" size={18} />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-slate-900">Bài tập &amp; Đề thi được giao</h2>
                <p className="text-xs text-slate-500">Tổng hợp bài tập từ tất cả các lớp học</p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {(
                [
                  { id: "all", label: "Tất cả" },
                  { id: "pending", label: "Chưa làm" },
                  { id: "completed", label: "Đã nộp" },
                  { id: "adaptive", label: "AI" },
                ] as Array<{ id: ExamFilterTab; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setExamFilter(tab.id)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                    examFilter === tab.id
                      ? "bg-violet-600 text-white shadow-xs"
                      : "bg-slate-100 text-slate-600 hover:bg-violet-50 hover:text-violet-700"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="p-5 sm:p-6 bg-slate-50/40 space-y-2.5 max-h-[420px] overflow-y-auto">
            {filteredExams.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-white/80 py-10 px-4 text-center text-xs text-slate-400">
                Chưa có bài tập nào trong mục này.
              </div>
            ) : (
              filteredExams.map((assign) => (
                <div
                  key={assign.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs hover:border-violet-200 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                          assign.submission ? "bg-emerald-500" : "bg-violet-500"
                        }`}
                      />
                      <span className="text-sm font-bold text-slate-800">{assign.title}</span>
                      {assign.isAdaptive && (
                        <span className="rounded-lg bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-700">
                          Cá nhân hóa AI
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-2 pl-4">
                      {assign.classroom?.name && (
                        <span className="font-semibold text-violet-700">{assign.classroom.name}</span>
                      )}
                      <span>{assign.topic || "Bài tập"}</span>
                      <span>·</span>
                      <span>Hạn {formatDateTime(assign.dueDate)}</span>
                    </div>
                  </div>

                  {assign.submission ? (
                    <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-100/90 px-3 py-1.5 text-xs font-bold text-emerald-700 shrink-0">
                      <Icon name="check" size={14} />
                      Đã nộp ({assign.submission.correctAnswers}/{assign.submission.totalQuestions})
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={!assign.questions?.length}
                      onClick={() => onStartAssignment(assign)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:from-violet-700 hover:to-indigo-700 cursor-pointer shrink-0 disabled:opacity-50"
                    >
                      <Icon name="play" size={13} />
                      <span>Làm bài</span>
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        {/* Schedule Card */}
        <div className="xl:col-span-5 overflow-hidden rounded-[28px] border border-slate-200/90 bg-white shadow-[0_10px_30px_-10px_rgba(32,32,56,0.06)]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-slate-50/80 via-indigo-50/40 to-white px-5 py-4 sm:px-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-blue-600 text-white shadow-xs">
                <Icon name="calendar" size={18} />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-slate-900">Lịch học &amp; Hạn nộp</h2>
                <p className="text-xs text-slate-500">{dateRangeLabel}</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex rounded-xl border border-slate-200 bg-white p-0.5">
                <button
                  type="button"
                  onClick={() => setScheduleDisplay("agenda")}
                  className={`rounded-lg px-2.5 py-1 text-xs font-bold cursor-pointer ${
                    scheduleDisplay === "agenda"
                      ? "bg-violet-600 text-white"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Agenda
                </button>
                <button
                  type="button"
                  onClick={() => setScheduleDisplay("calendar")}
                  className={`rounded-lg px-2.5 py-1 text-xs font-bold cursor-pointer ${
                    scheduleDisplay === "calendar"
                      ? "bg-violet-600 text-white"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Tuần
                </button>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    setScheduleDate((d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - 7))
                  }
                  className="h-8 w-8 rounded-xl border border-slate-200 bg-white flex items-center justify-center text-slate-600 hover:bg-slate-50 cursor-pointer"
                  aria-label="Tuần trước"
                >
                  <Icon name="chevronLeft" size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => setScheduleDate(new Date())}
                  className="h-8 px-2.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Hôm nay
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setScheduleDate((d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7))
                  }
                  className="h-8 w-8 rounded-xl border border-slate-200 bg-white flex items-center justify-center text-slate-600 hover:bg-slate-50 cursor-pointer"
                  aria-label="Tuần sau"
                >
                  <Icon name="chevronRight" size={15} />
                </button>
              </div>
            </div>
          </div>

          <div className="p-5 bg-slate-50/40 max-h-[420px] overflow-y-auto">
            {scheduleDisplay === "calendar" ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {weekDays.map((col) => (
                  <div
                    key={col.label}
                    className="rounded-2xl border border-slate-200/80 bg-white p-3 space-y-2"
                  >
                    <div className="text-xs font-bold text-slate-600 flex items-center justify-between">
                      <span>{col.label}</span>
                      <span className="text-[11px] text-slate-400">
                        {col.day.getDate()}/{col.day.getMonth() + 1}
                      </span>
                    </div>
                    {col.assignments.length === 0 ? (
                      <div className="text-[11px] text-slate-400">Không có hạn nộp</div>
                    ) : (
                      col.assignments.map((assign) => (
                        <button
                          key={assign.id}
                          type="button"
                          onClick={() => {
                            if (!assign.submission && assign.questions?.length) {
                              onStartAssignment(assign);
                            }
                          }}
                          className="w-full text-left rounded-xl bg-violet-50 border border-violet-200/70 px-2.5 py-1.5 text-[11.5px] font-semibold text-violet-800 hover:bg-violet-100 cursor-pointer"
                        >
                          {assign.title}
                        </button>
                      ))
                    )}
                  </div>
                ))}
              </div>
            ) : assignments.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-white/80 py-10 px-4 text-center text-xs text-slate-400">
                Chưa có lịch hạn nộp bài tập nào.
              </div>
            ) : (
              <div className="space-y-2.5">
                {assignments.map((assign) => (
                  <div
                    key={assign.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-800 truncate">{assign.title}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {formatDateTime(assign.dueDate)}
                        {assign.classroom?.name ? ` · ${assign.classroom.name}` : ""}
                      </div>
                    </div>
                    {assign.submission ? (
                      <span className="rounded-lg bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-700 shrink-0">
                        Đã nộp
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={!assign.questions?.length}
                        onClick={() => onStartAssignment(assign)}
                        className="rounded-xl bg-violet-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-violet-700 shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        Làm bài
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Class Detail Modal */}
      {detailClass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs"
            onClick={() => setDetailClassId(null)}
          />
          <div className="relative w-full max-w-2xl overflow-hidden rounded-3xl bg-white shadow-2xl border border-slate-100 z-10 max-h-[90vh] flex flex-col">
            <div
              className={`bg-gradient-to-r ${getCardHeaderGradient(
                detailClass.classroom.color,
                detailClass.classroom.subject
              )} p-6 text-white shrink-0`}
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 mb-2 flex-wrap">
                    <span className="rounded-lg bg-white/20 backdrop-blur-xs px-2.5 py-0.5 text-xs font-bold text-white border border-white/20">
                      {detailClass.classroom.subject || "Toán"}
                    </span>
                    {detailClass.code && (
                      <span className="rounded-lg bg-amber-400/20 backdrop-blur-xs px-2 py-0.5 text-xs font-semibold text-amber-100 border border-amber-300/30 font-mono">
                        Mã lớp: {detailClass.code}
                      </span>
                    )}
                  </div>
                  <h2 className="text-xl sm:text-2xl font-bold leading-tight text-white mb-1">
                    {detailClass.classroom.name}
                  </h2>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-white/85">
                    <span className="font-semibold text-white">
                      Giáo viên: {detailClass.teacherName}
                    </span>
                    <span>•</span>
                    <span>{detailClass.studentCount} học sinh</span>
                    {detailClass.schoolCode && (
                      <>
                        <span>•</span>
                        <span>Mã trường: {detailClass.schoolCode}</span>
                      </>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setDetailClassId(null)}
                  className="rounded-xl p-1.5 text-white/80 hover:bg-white/20 hover:text-white transition-colors cursor-pointer"
                  aria-label="Đóng"
                >
                  <Icon name="close" size={18} />
                </button>
              </div>
            </div>

            <div className="flex border-b border-slate-100 bg-slate-50/80 px-6 shrink-0 overflow-x-auto">
              {[
                { id: "assignments" as const, label: `Bài tập (${detailClass.assignments.length})` },
                { id: "overview" as const, label: "Tổng quan lớp" },
                { id: "members" as const, label: `Bạn cùng lớp (${detailClass.studentCount})` },
                { id: "qa" as const, label: "Hỏi đáp & Đánh giá" },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setDetailModalTab(tab.id)}
                  className={`border-b-2 py-3 px-3.5 text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                    detailModalTab === tab.id
                      ? "border-violet-600 text-violet-700 bg-white"
                      : "border-transparent text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="p-6 overflow-y-auto flex-1 space-y-4">
              {detailModalTab === "assignments" && (
                <div className="space-y-3">
                  {detailClass.assignments.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400">
                      Lớp học này hiện chưa có bài tập nào được giao.
                    </div>
                  ) : (
                    detailClass.assignments.map((assign) => (
                      <div
                        key={assign.id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3.5"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-bold text-slate-800">{assign.title}</span>
                            {assign.isAdaptive && (
                              <span className="rounded-md bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-700">
                                Cá nhân hóa AI
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 mt-1">
                            {assign.topic || "Bài tập"} · Hạn {formatDateTime(assign.dueDate)}
                          </div>
                        </div>

                        {assign.submission ? (
                          <span className="inline-flex items-center gap-1 rounded-xl bg-emerald-100 px-3 py-1.5 text-xs font-bold text-emerald-700 shrink-0">
                            <Icon name="check" size={14} />
                            Đã nộp ({assign.submission.correctAnswers}/{assign.submission.totalQuestions})
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={!assign.questions?.length}
                            onClick={() => {
                              setDetailClassId(null);
                              onStartAssignment(assign);
                            }}
                            className="rounded-xl bg-violet-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-violet-700 cursor-pointer shrink-0 disabled:opacity-50"
                          >
                            Làm bài ngay
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}

              {detailModalTab === "overview" && (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4 text-sm text-slate-600 leading-relaxed">
                    {detailClass.description}
                  </div>
                  <div className="grid grid-cols-3 gap-2.5 text-center">
                    <div className="rounded-2xl bg-violet-50/70 p-3 border border-violet-100">
                      <div className="text-sm font-extrabold text-violet-900">
                        {detailClass.assignments.length}
                      </div>
                      <div className="text-[11px] text-slate-500">Tổng bài tập</div>
                    </div>
                    <div className="rounded-2xl bg-emerald-50/70 p-3 border border-emerald-100">
                      <div className="text-sm font-extrabold text-emerald-900">
                        {detailClass.progress}%
                      </div>
                      <div className="text-[11px] text-slate-500">Tiến độ</div>
                    </div>
                    <div className="rounded-2xl bg-amber-50/70 p-3 border border-amber-100">
                      <div className="text-sm font-extrabold text-amber-900">
                        {detailClass.totalMinutes} phút
                      </div>
                      <div className="text-[11px] text-slate-500">Thời lượng</div>
                    </div>
                  </div>
                  {detailClass.isCompleted && (
                    <button
                      type="button"
                      onClick={() => {
                        const cid = detailClass.classroom.id;
                        setDetailClassId(null);
                        setCertificateClassId(cid);
                      }}
                      className="w-full flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 py-3 text-xs font-bold text-white cursor-pointer"
                    >
                      <Icon name="award" size={16} />
                      <span>Nhận chứng chỉ hoàn thành lớp học</span>
                    </button>
                  )}
                </div>
              )}

              {detailModalTab === "members" && (
                <div className="space-y-2">
                  {detailClass.matchesPrimaryRoster && classMembers?.students?.length ? (
                    classMembers.students.map((st) => (
                      <div
                        key={st.id}
                        className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200/75 bg-slate-50/70 px-3.5 py-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-8 h-8 rounded-xl bg-violet-100 text-violet-700 text-xs font-bold flex items-center justify-center shrink-0">
                            {st.avatar || "HS"}
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-800 truncate">{st.name}</div>
                            <div className="text-[10.5px] text-slate-400 font-mono">
                              {st.studentCode || `HS-${st.id}`}
                            </div>
                          </div>
                        </div>
                        <span className="text-xs font-bold text-amber-600 shrink-0">
                          🌸 {st.lotusPoints || 0} điểm sen
                        </span>
                      </div>
                    ))
                  ) : (
                    <div className="rounded-2xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
                      Hiện có {detailClass.studentCount} học sinh tham gia lớp học này.
                    </div>
                  )}
                </div>
              )}

              {detailModalTab === "qa" && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between rounded-2xl bg-violet-50/60 border border-violet-100 p-4">
                    <span className="text-xs font-bold text-slate-700">Đánh giá lớp học:</span>
                    <div className="flex items-center gap-1 text-amber-500">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() =>
                            setRatingsByClass((prev) => ({
                              ...prev,
                              [detailClass.classroom.id]: star,
                            }))
                          }
                          aria-label={`Đánh giá ${star} sao`}
                          className="cursor-pointer"
                        >
                          <Icon
                            name="star"
                            size={18}
                            fill={
                              star <= (ratingsByClass[detailClass.classroom.id] ?? 0)
                                ? "currentColor"
                                : "none"
                            }
                          />
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    {(questionsByClass[detailClass.classroom.id] ?? []).map((item, idx) => (
                      <div
                        key={`${item}-${idx}`}
                        className="rounded-xl bg-slate-50 border border-slate-100 px-3.5 py-2.5 text-xs text-slate-700"
                      >
                        {item}
                      </div>
                    ))}
                  </div>

                  <form onSubmit={handleQuestionSubmit} className="flex gap-2">
                    <input
                      value={questionInput}
                      onChange={(e) => setQuestionInput(e.target.value)}
                      placeholder="Nhập câu hỏi hoặc ghi chú học tập..."
                      className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2 text-xs text-slate-800 focus:border-violet-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="rounded-xl bg-violet-600 px-4 py-2 text-xs font-bold text-white hover:bg-violet-700 cursor-pointer"
                    >
                      Gửi
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Enter Invite Code Modal */}
      {isCodeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs"
            onClick={() => setIsCodeModalOpen(false)}
          />
          <div className="relative w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl border border-slate-100 z-10">
            <div className="bg-gradient-to-r from-violet-600 to-indigo-700 p-6 text-white text-center relative">
              <button
                type="button"
                onClick={() => setIsCodeModalOpen(false)}
                className="absolute top-4 right-4 rounded-xl p-1 text-white/80 hover:bg-white/20 transition-colors cursor-pointer"
                aria-label="Đóng"
              >
                <Icon name="close" size={18} />
              </button>

              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-white/20 backdrop-blur-md mb-2 shadow-inner ring-2 ring-white/30">
                <Icon name="key" size={26} className="text-white" />
              </div>
              <h3 className="text-lg font-bold">Nhập mã tham gia lớp học</h3>
              <p className="mt-1 text-xs text-violet-100">
                Nhập mã do Thầy/Cô cung cấp để vào lớp ngay lập tức!
              </p>
            </div>

            <form onSubmit={(e) => void handleJoinByCode(e)} className="p-6 space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Mã lớp học</label>
                <input
                  type="text"
                  autoFocus
                  value={joinCode}
                  onChange={(e) => {
                    setJoinCode(e.target.value.toUpperCase());
                    setJoinError("");
                  }}
                  maxLength={12}
                  placeholder="VD: A1B2C3D4E5"
                  className="w-full rounded-2xl border border-slate-300 py-3 px-4 text-center text-lg font-extrabold uppercase tracking-widest text-violet-700 placeholder-slate-300 focus:border-violet-600 focus:outline-none focus:ring-4 focus:ring-violet-500/10"
                />
                {joinError && <p className="text-xs text-rose-500 font-medium">{joinError}</p>}
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCodeModalOpen(false)}
                  className="w-1/3 rounded-xl border border-slate-200 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={joining}
                  className="flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-violet-600 py-2.5 text-xs font-bold text-white shadow-md shadow-violet-200 hover:bg-violet-700 transition-all active:scale-95 cursor-pointer disabled:opacity-60"
                >
                  <span>{joining ? "Đang tham gia..." : "Vào lớp ngay"}</span>
                  <Icon name="arrow" size={15} />
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Certificate Modal */}
      {certificateClass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs"
            onClick={() => setCertificateClassId(null)}
          />
          <div className="relative w-full max-w-lg rounded-3xl border-8 border-double border-violet-300 bg-white p-8 text-center shadow-2xl z-10">
            <button
              type="button"
              onClick={() => setCertificateClassId(null)}
              className="absolute top-3 right-3 rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 cursor-pointer"
              aria-label="Đóng"
            >
              <Icon name="close" size={18} />
            </button>
            <img src="/images/dnu-icon.png" alt="Chứng nhận" className="mx-auto mb-3 w-14 h-14 object-contain" />
            <p className="text-xs font-extrabold tracking-widest text-violet-700 uppercase">
              SMART LOTUS ACADEMY
            </p>
            <h2 className="my-4 text-2xl font-extrabold text-slate-900">Chứng nhận hoàn thành</h2>
            <p className="text-sm text-slate-600">Chứng nhận học sinh đã hoàn thành 100% bài tập của lớp</p>
            <h3 className="my-3 text-xl font-extrabold text-violet-700">
              {certificateClass.classroom.name}
            </h3>
            <button
              type="button"
              onClick={() => window.print()}
              className="mt-4 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 px-6 py-2.5 text-xs font-bold text-white shadow-sm hover:from-violet-700 hover:to-indigo-700 cursor-pointer"
            >
              In chứng nhận
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
