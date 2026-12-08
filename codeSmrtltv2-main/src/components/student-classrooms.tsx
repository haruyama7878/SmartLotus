"use client";

import { useEffect, useMemo, useState, type FormEvent, type KeyboardEvent } from "react";
import type { Assignment } from "@/lib/assignment-data";
import { smartLotusApi, type ClassroomInvitation } from "@/lib/api";
import type { Classroom } from "@/lib/student-data";
import "@/app/lms-classroom.css";
import { Icon } from "./icons";

type LmsView = "dashboard" | "course" | "learn";
type CategoryTab = "all" | "active" | "online" | "extra" | "favorites";
type CourseStatusFilter = "all" | "started" | "not-started" | "completed";
type ExamTab = "all" | "adaptive" | "standard";
type ExamStatusFilter = "all" | "pending" | "completed";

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

interface LmsCourseItem {
  classroom: Classroom;
  code: string;
  schoolCode: string;
  teacherName: string;
  studentCount: number;
  assignments: Assignment[];
  pendingCount: number;
  completedCount: number;
  totalMinutes: number;
  progress: number;
  status: "not-started" | "started" | "completed";
  matchesPrimaryRoster: boolean;
}

const LMS_FAVORITES_KEY = "smart-lotus-lms-favorites";
const LMS_RATINGS_KEY = "smart-lotus-lms-ratings";
const LMS_QUESTIONS_KEY = "smart-lotus-lms-questions";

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

function getTeacherInitials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(-2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "GV"
  );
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

  // Utility actions
  const [joinCode, setJoinCode] = useState("");
  const [joining, setJoining] = useState(false);

  // Navigation & filter states from website-cloning-request
  const [view, setView] = useState<LmsView>("dashboard");
  const [selectedClassId, setSelectedClassId] = useState<string>("");
  const [categoryTab, setCategoryTab] = useState<CategoryTab>("all");
  const [statusFilter, setStatusFilter] = useState<CourseStatusFilter>("all");
  const [courseSearchOpen, setCourseSearchOpen] = useState(false);
  const [courseSearch, setCourseSearch] = useState("");

  // Exam panel states
  const [examTab, setExamTab] = useState<ExamTab>("all");
  const [examStatusFilter, setExamStatusFilter] = useState<ExamStatusFilter>("all");
  const [examSearchOpen, setExamSearchOpen] = useState(false);
  const [examSearch, setExamSearch] = useState("");

  // Schedule panel states
  const [scheduleDisplay, setScheduleDisplay] = useState<"agenda" | "calendar">("agenda");
  const [schedulePeriod, setSchedulePeriod] = useState<"week" | "month" | "day">("week");
  const [scheduleDate, setScheduleDate] = useState<Date>(() => new Date());

  // Detail & Learn view states
  const [detailTab, setDetailTab] = useState("Tổng quan");
  const [certificateOpen, setCertificateOpen] = useState(false);
  const [questionInput, setQuestionInput] = useState("");
  const [railOpen, setRailOpen] = useState(true);
  const [lessonGroupOpen, setLessonGroupOpen] = useState(true);
  const [railTab, setRailTab] = useState("Giáo trình");
  const [activeAssignmentIndex, setActiveAssignmentIndex] = useState(0);
  const [autoNext, setAutoNext] = useState(true);
  const [studyPlaying, setStudyPlaying] = useState(false);
  const [studySeconds, setStudySeconds] = useState(0);

  // Persisted favorites, ratings, Q&A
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
      return JSON.parse(window.localStorage.getItem(LMS_QUESTIONS_KEY) || "{}") as Record<string, string[]>;
    } catch {
      return {};
    }
  });

  async function fetchClassroomBundle() {
    const [classRes, assignRes, codeRes, inviteRes] = await Promise.allSettled([
      smartLotusApi.getClassrooms(),
      smartLotusApi.getAssignments(),
      smartLotusApi.getStudentCode(),
      smartLotusApi.getClassroomInvitations(),
    ]);

    return { classRes, assignRes, codeRes, inviteRes };
  }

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

  async function loadAllData() {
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

  useEffect(() => {
    if (!studyPlaying) return;
    const timer = window.setInterval(() => setStudySeconds((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, [studyPlaying]);

  async function joinClass(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!joinCode.trim()) {
      setError("Nhập mã lớp do giáo viên chia sẻ.");
      return;
    }
    setJoining(true);
    setError("");
    setNotice("");
    try {
      await smartLotusApi.joinClassroom(joinCode.trim());
      setJoinCode("");
      setLoading(true);
      await loadAllData();
      setNotice("Đã tham gia lớp học mới thành công.");
    } catch (joinError) {
      setError(joinError instanceof Error ? joinError.message : "Không thể tham gia lớp học");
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
        await loadAllData();
      }
    } catch (responseError) {
      setError(responseError instanceof Error ? responseError.message : "Không thể phản hồi lời mời");
    }
  }

  async function copyStudentCode() {
    if (!studentCode) return;
    try {
      await navigator.clipboard.writeText(studentCode);
      setNotice("Đã sao chép mã ID. Hãy gửi mã này cho giáo viên.");
    } catch {
      setError("Không thể sao chép tự động. Hãy chọn và sao chép mã ID hiển thị.");
    }
  }

  function toggleFavorite(classId: string) {
    setFavorites((prev) =>
      prev.includes(classId) ? prev.filter((item) => item !== classId) : [...prev, classId]
    );
  }

  const courseItems = useMemo<LmsCourseItem[]>(() => {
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
      const status: LmsCourseItem["status"] =
        classAssignments.length === 0
          ? "not-started"
          : completedCount === classAssignments.length
            ? "completed"
            : "started";

      return {
        classroom,
        code,
        schoolCode,
        teacherName: classroom.teacherName || "Giáo viên bộ môn",
        studentCount,
        assignments: classAssignments,
        pendingCount,
        completedCount,
        totalMinutes,
        progress,
        status,
        matchesPrimaryRoster,
      };
    });
  }, [assignments, classMembers, classrooms]);

  const categoryFiltered = useMemo(() => {
    const query = courseSearch.trim().toLowerCase();
    return courseItems.filter((item) => {
      if (categoryTab === "active" && item.pendingCount === 0) return false;
      if (categoryTab === "online" && item.classroom.isRegisteredClass) return false;
      if (
        categoryTab === "extra" &&
        !`${item.classroom.name} ${item.classroom.subject}`.toLowerCase().includes("nâng cao") &&
        !`${item.classroom.name} ${item.classroom.subject}`.toLowerCase().includes("bồi dưỡng") &&
        !`${item.classroom.name} ${item.classroom.subject}`.toLowerCase().includes("violympic")
      ) {
        return false;
      }
      if (categoryTab === "favorites" && !favorites.includes(item.classroom.id)) return false;

      if (!query) return true;
      return (
        item.classroom.name.toLowerCase().includes(query) ||
        item.classroom.subject.toLowerCase().includes(query) ||
        item.teacherName.toLowerCase().includes(query) ||
        item.code.toLowerCase().includes(query)
      );
    });
  }, [categoryTab, courseItems, courseSearch, favorites]);

  const filteredCourses = useMemo(
    () =>
      categoryFiltered.filter(
        (item) => statusFilter === "all" || item.status === statusFilter
      ),
    [categoryFiltered, statusFilter]
  );

  const statusCounts = useMemo(
    () => ({
      all: categoryFiltered.length,
      started: categoryFiltered.filter((item) => item.status === "started").length,
      "not-started": categoryFiltered.filter((item) => item.status === "not-started").length,
      completed: categoryFiltered.filter((item) => item.status === "completed").length,
    }),
    [categoryFiltered]
  );

  // Exam panel filtering
  const examFilteredTab = useMemo(() => {
    const query = examSearch.trim().toLowerCase();
    return assignments.filter((item) => {
      if (examTab === "adaptive" && !item.isAdaptive) return false;
      if (examTab === "standard" && item.isAdaptive) return false;
      if (!query) return true;
      return (
        item.title.toLowerCase().includes(query) ||
        (item.topic || "").toLowerCase().includes(query) ||
        (item.classroom?.name || "").toLowerCase().includes(query)
      );
    });
  }, [assignments, examSearch, examTab]);

  const examCounts = useMemo(
    () => ({
      all: examFilteredTab.length,
      pending: examFilteredTab.filter((item) => !item.submission).length,
      completed: examFilteredTab.filter((item) => Boolean(item.submission)).length,
    }),
    [examFilteredTab]
  );

  const filteredExams = useMemo(
    () =>
      examFilteredTab.filter((item) => {
        if (examStatusFilter === "pending") return !item.submission;
        if (examStatusFilter === "completed") return Boolean(item.submission);
        return true;
      }),
    [examFilteredTab, examStatusFilter]
  );

  // Schedule panel dates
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

  const dateLabel = useMemo(() => {
    const end = new Date(weekStart);
    end.setDate(weekStart.getDate() + 6);
    if (schedulePeriod === "month") {
      return `Tháng ${scheduleDate.getMonth() + 1}, ${scheduleDate.getFullYear()}`;
    }
    if (schedulePeriod === "day") {
      return `${scheduleDate.getDate()} thg ${scheduleDate.getMonth() + 1}, ${scheduleDate.getFullYear()}`;
    }
    if (weekStart.getMonth() !== end.getMonth()) {
      return `${weekStart.getDate()} thg ${weekStart.getMonth() + 1} – ${end.getDate()} thg ${end.getMonth() + 1}, ${end.getFullYear()}`;
    }
    return `${weekStart.getDate()} – ${end.getDate()} thg ${weekStart.getMonth() + 1}, ${end.getFullYear()}`;
  }, [scheduleDate, schedulePeriod, weekStart]);

  function moveScheduleDate(direction: number) {
    setScheduleDate((current) => {
      const next = new Date(current);
      if (schedulePeriod === "month") next.setMonth(next.getMonth() + direction);
      else next.setDate(next.getDate() + direction * (schedulePeriod === "week" ? 7 : 1));
      return next;
    });
  }

  const selectedCourse = useMemo(
    () => courseItems.find((item) => item.classroom.id === selectedClassId) ?? courseItems[0] ?? null,
    [courseItems, selectedClassId]
  );

  function openCourseDetail(item: LmsCourseItem) {
    setSelectedClassId(item.classroom.id);
    setDetailTab("Tổng quan");
    setActiveAssignmentIndex(0);
    setStudyPlaying(false);
    setStudySeconds(0);
    setView("course");
  }

  function openCourseLearn(item: LmsCourseItem, assignmentIndex = 0) {
    setSelectedClassId(item.classroom.id);
    setActiveAssignmentIndex(assignmentIndex);
    setStudyPlaying(false);
    setStudySeconds(0);
    setView("learn");
  }

  function handleQuestionSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedCourse || !questionInput.trim()) return;
    const cid = selectedCourse.classroom.id;
    setQuestionsByClass((prev) => ({
      ...prev,
      [cid]: [...(prev[cid] ?? []), questionInput.trim()],
    }));
    setQuestionInput("");
  }

  // Render View 2: Course Detail
  if (view === "course" && selectedCourse) {
    const cid = selectedCourse.classroom.id;
    const isFav = favorites.includes(cid);
    const courseRating = ratingsByClass[cid] ?? 0;
    const courseQuestions = questionsByClass[cid] ?? [];
    const detailTabs = [
      "Tổng quan",
      "Giáo trình & Bài tập",
      "Bạn cùng lớp",
      "Đánh giá",
      "Hỏi Đáp",
      "Diễn đàn",
    ];

    return (
      <div className="lms-classroom-root lms-classroom-stack">
        <div className="lms-detail-page">
          <section className="lms-detail-hero">
            <span className="lms-detail-hero-accent" />
            <button
              type="button"
              className="lms-detail-topbar-back"
              onClick={() => setView("dashboard")}
            >
              <Icon name="chevronLeft" size={16} /> Quay lại lớp học
            </button>
            <h1>
              {selectedCourse.classroom.name}
              {selectedCourse.code ? ` (${selectedCourse.code})` : ""}
            </h1>
          </section>

          <div className="lms-detail-background">
            <div className="lms-detail-layout">
              <div>
                <button
                  type="button"
                  className="lms-detail-cover"
                  onClick={() => openCourseLearn(selectedCourse)}
                  aria-label="Vào không gian học lớp học"
                >
                  <img src="/images/course-original.png" alt="Hình ảnh lớp học" />
                  <span className="lms-detail-play">
                    <Icon name="play" size={30} />
                  </span>
                </button>

                <div className="lms-detail-tabs" role="tablist">
                  {detailTabs.map((item) => (
                    <button
                      type="button"
                      role="tab"
                      aria-selected={detailTab === item}
                      key={item}
                      className={detailTab === item ? "active" : ""}
                      onClick={() => setDetailTab(item)}
                    >
                      {item}
                      {item === "Diễn đàn" && <Icon name="external" size={12} />}
                    </button>
                  ))}
                </div>

                <div className="lms-detail-tab-content">
                  {detailTab === "Tổng quan" && (
                    <>
                      <h2>Tổng quan lớp học</h2>
                      <p>
                        {selectedCourse.classroom.description?.trim() ||
                          `Chào mừng bạn đến với ${selectedCourse.classroom.name} (${selectedCourse.classroom.subject}). Theo dõi bài tập và tiến độ học tập tại đây.`}
                      </p>
                      <p>
                        <strong>Giáo viên phụ trách:</strong> {selectedCourse.teacherName}
                        {selectedCourse.schoolCode ? ` · Mã trường: ${selectedCourse.schoolCode}` : ""}
                        {selectedCourse.code ? ` · Mã lớp: ${selectedCourse.code}` : ""}
                      </p>
                    </>
                  )}

                  {detailTab === "Giáo trình & Bài tập" && (
                    <>
                      <h2>Bài tập được giao ({selectedCourse.assignments.length})</h2>
                      {selectedCourse.assignments.length === 0 ? (
                        <p>Hiện chưa có bài tập nào được giao trong lớp này.</p>
                      ) : (
                        <div className="lms-detail-lesson-list">
                          {selectedCourse.assignments.map((assign, index) => (
                            <button
                              type="button"
                              key={assign.id}
                              className="lms-detail-lesson-row"
                              onClick={() => {
                                if (assign.submission || !assign.questions?.length) {
                                  openCourseLearn(selectedCourse, index);
                                } else {
                                  onStartAssignment(assign);
                                }
                              }}
                            >
                              <span>
                                <strong>{index + 1}. {assign.title}</strong>
                                <br />
                                <small style={{ color: "#64748b" }}>
                                  {assign.topic || "Bài tập"} · Hạn {formatDateTime(assign.dueDate)}
                                  {assign.submission
                                    ? ` · Đã nộp (${assign.submission.correctAnswers}/${assign.submission.totalQuestions} đúng)`
                                    : ""}
                                </small>
                              </span>
                              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "#6d28d9", fontWeight: 700 }}>
                                {assign.submission ? "Đã xong" : "Làm bài"}
                                <Icon name="chevronRight" size={16} />
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  )}

                  {detailTab === "Bạn cùng lớp" && (
                    <>
                      <h2>Danh sách bạn cùng lớp</h2>
                      {selectedCourse.matchesPrimaryRoster && classMembers?.students?.length ? (
                        <div className="lms-detail-lesson-list">
                          {classMembers.students.map((st) => (
                            <div className="lms-detail-lesson-row" key={st.id}>
                              <span>
                                <strong>{st.name}</strong>{" "}
                                <small style={{ color: "#64748b" }}>({st.studentCode || `HS-${st.id}`})</small>
                              </span>
                              <strong style={{ color: "#d97706" }}>{st.lotusPoints || 0} điểm sen</strong>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p>Lớp hiện có {selectedCourse.studentCount} học sinh tham gia.</p>
                      )}
                    </>
                  )}

                  {detailTab === "Đánh giá" && (
                    <>
                      <h2>Đánh giá lớp học</h2>
                      <p>
                        {courseRating
                          ? `Bạn đã đánh giá ${courseRating}/5 sao cho lớp học này.`
                          : "Chưa có đánh giá. Hãy chọn số sao ở cột bên phải để đánh giá lớp học."}
                      </p>
                    </>
                  )}

                  {detailTab === "Hỏi Đáp" && (
                    <>
                      <h2>Hỏi Đáp với giáo viên</h2>
                      {courseQuestions.map((item, idx) => (
                        <p className="lms-submitted-question" key={`${item}-${idx}`}>
                          {item}
                        </p>
                      ))}
                      <form className="lms-question-form" onSubmit={handleQuestionSubmit}>
                        <input
                          value={questionInput}
                          onChange={(e) => setQuestionInput(e.target.value)}
                          placeholder="Nhập câu hỏi hoặc ghi chú của bạn..."
                        />
                        <button type="submit">Gửi câu hỏi</button>
                      </form>
                    </>
                  )}

                  {detailTab === "Diễn đàn" && (
                    <>
                      <h2>Diễn đàn lớp học</h2>
                      <p>Chưa có thảo luận nào trong lớp học này. Bạn có thể đặt câu hỏi ở mục Hỏi Đáp.</p>
                    </>
                  )}
                </div>
              </div>

              <aside className="lms-detail-sidebar">
                <div className="lms-teacher-badge">
                  <span className="lms-avatar-circle">{getTeacherInitials(selectedCourse.teacherName)}</span>
                  <span>{selectedCourse.teacherName}</span>
                </div>

                <div className="lms-detail-stars" aria-label="Đánh giá lớp học">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      type="button"
                      key={star}
                      onClick={() => setRatingsByClass((prev) => ({ ...prev, [cid]: star }))}
                      aria-label={`Đánh giá ${star} sao`}
                    >
                      <Icon
                        name="star"
                        size={18}
                        fill={star <= courseRating ? "currentColor" : "none"}
                      />
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  className="lms-detail-primary-button"
                  onClick={() => openCourseLearn(selectedCourse)}
                >
                  Tiếp tục học
                </button>

                <button
                  type="button"
                  className="lms-detail-primary-button"
                  onClick={() =>
                    selectedCourse.progress === 100 && selectedCourse.assignments.length > 0
                      ? setCertificateOpen(true)
                      : setNotice("Bạn cần hoàn thành toàn bộ bài tập trong lớp để nhận chứng nhận.")
                  }
                >
                  Nhận chứng chỉ
                </button>

                <button
                  type="button"
                  className="lms-detail-favorite"
                  onClick={() => toggleFavorite(cid)}
                >
                  <Icon name="heart" size={16} fill={isFav ? "currentColor" : "none"} />
                  <span>{isFav ? "Đã thêm vào mục yêu thích" : "Thêm vào mục yêu thích"}</span>
                </button>

                <div className="lms-detail-facts">
                  <div>
                    <Icon name="clock" size={18} />
                    <span>Thời lượng</span>
                    <strong>{selectedCourse.totalMinutes} p</strong>
                  </div>
                  <div>
                    <Icon name="book" size={18} />
                    <span>Bài tập</span>
                    <strong>{selectedCourse.assignments.length}</strong>
                  </div>
                  <div>
                    <Icon name="tag" size={18} />
                    <span>Môn học</span>
                    <strong>{selectedCourse.classroom.subject || "Toán"}</strong>
                  </div>
                  <div>
                    <Icon name="users" size={18} />
                    <span>Học sinh</span>
                    <strong>{selectedCourse.studentCount}</strong>
                  </div>
                </div>
              </aside>
            </div>
          </div>
        </div>

        {notice && (
          <p className="lms-feedback-status" role="status">
            {notice}
          </p>
        )}

        {certificateOpen && (
          <div className="lms-modal-backdrop" onClick={() => setCertificateOpen(false)}>
            <div
              className="lms-certificate-modal"
              role="dialog"
              aria-modal="true"
              aria-label="Chứng chỉ hoàn thành"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                className="lms-utility-btn"
                style={{ position: "absolute", top: 12, right: 12 }}
                onClick={() => setCertificateOpen(false)}
                aria-label="Đóng"
              >
                <Icon name="close" size={16} />
              </button>
              <img src="/images/dnu-icon.png" alt="Biểu tượng chứng nhận" />
              <p style={{ margin: 0, color: "#6d28d9", fontWeight: 700 }}>SMART LOTUS ACADEMY</p>
              <h2 style={{ margin: "18px 0", fontSize: 24 }}>Chứng nhận hoàn thành</h2>
              <p>Chứng nhận học sinh đã hoàn thành 100% bài tập của lớp</p>
              <h3 style={{ margin: "12px 0", color: "#6d28d9", fontSize: 22 }}>
                {selectedCourse.classroom.name}
              </h3>
              <button
                type="button"
                className="lms-detail-primary-button"
                style={{ maxWidth: 200, margin: "22px auto 0" }}
                onClick={() => window.print()}
              >
                In chứng nhận
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Render View 3: Learning Stage View
  if (view === "learn" && selectedCourse) {
    const classAssignments = selectedCourse.assignments;
    const currentAssign = classAssignments[activeAssignmentIndex] ?? null;
    const elapsed = `${Math.floor(studySeconds / 60)
      .toString()
      .padStart(2, "0")}:${(studySeconds % 60).toString().padStart(2, "0")}`;

    function selectLesson(idx: number) {
      if (classAssignments.length === 0) return;
      setActiveAssignmentIndex(Math.max(0, Math.min(classAssignments.length - 1, idx)));
      setStudyPlaying(false);
      setStudySeconds(0);
    }

    return (
      <div className="lms-classroom-root lms-classroom-stack">
        <div className={`lms-learning-page ${railOpen ? "" : "lms-learning-page-wide"}`}>
          <section className="lms-learning-main">
            <div className="lms-learning-title-row">
              <div className="lms-learning-progress">
                <span>{selectedCourse.progress}%</span>
              </div>
              <button
                type="button"
                className="lms-learning-title"
                onClick={() => setView("course")}
                title="Quay lại thông tin lớp học"
              >
                ← {selectedCourse.classroom.name}
              </button>
              <button
                type="button"
                className="lms-rail-toggle"
                onClick={() => setRailOpen(!railOpen)}
                aria-label={railOpen ? "Ẩn danh sách bài" : "Hiện danh sách bài"}
              >
                <Icon name="menu" size={22} />
              </button>
            </div>

            <div className="lms-video-stage">
              {currentAssign ? (
                <div className="lms-stage-card">
                  <span
                    style={{
                      padding: "4px 12px",
                      borderRadius: 999,
                      background: "rgba(139, 92, 246, 0.24)",
                      color: "#ddd6fe",
                      fontSize: 12,
                      fontWeight: 700,
                    }}
                  >
                    {currentAssign.topic || "Bài tập lớp học"}
                  </span>
                  <h2>{currentAssign.title}</h2>
                  <p>
                    Hạn nộp: {formatDateTime(currentAssign.dueDate)} ·{" "}
                    {currentAssign.questions?.length ?? 0} câu hỏi · Thời gian học: {elapsed}
                  </p>
                  {currentAssign.submission ? (
                    <div className="lms-exam-done">
                      <Icon name="check" size={16} /> Đã hoàn thành ·{" "}
                      {currentAssign.submission.correctAnswers}/
                      {currentAssign.submission.totalQuestions} câu đúng
                    </div>
                  ) : (
                    <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center" }}>
                      <button
                        type="button"
                        className="lms-resume-button"
                        disabled={!currentAssign.questions?.length}
                        onClick={() => onStartAssignment(currentAssign)}
                      >
                        <Icon name="play" size={18} />
                        <span>Bắt đầu làm bài</span>
                      </button>
                      <button
                        type="button"
                        className="lms-utility-btn"
                        onClick={() => setStudyPlaying((p) => !p)}
                      >
                        {studyPlaying ? "Tạm dừng đếm giờ" : "Bắt đầu ôn tập"}
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="lms-stage-card">
                  <h2>{selectedCourse.classroom.name}</h2>
                  <p>Lớp học hiện chưa có bài tập nào được giao. Hãy quay lại sau nhé!</p>
                  <button
                    type="button"
                    className="lms-resume-button"
                    onClick={() => setView("course")}
                  >
                    Quay lại thông tin lớp
                  </button>
                </div>
              )}
            </div>
          </section>

          {railOpen && (
            <aside className="lms-learning-rail">
              <div className="lms-lesson-controls">
                <button
                  type="button"
                  onClick={() => selectLesson(activeAssignmentIndex - 1)}
                  disabled={activeAssignmentIndex === 0}
                >
                  <Icon name="chevronLeft" size={15} /> TRƯỚC
                </button>
                <button
                  type="button"
                  className={`lms-auto-switch ${autoNext ? "on" : ""}`}
                  onClick={() => setAutoNext(!autoNext)}
                  aria-label="Tự động chuyển bài"
                  aria-pressed={autoNext}
                >
                  <span />
                </button>
                <button
                  type="button"
                  onClick={() => selectLesson(activeAssignmentIndex + 1)}
                  disabled={activeAssignmentIndex >= classAssignments.length - 1}
                >
                  KẾ TIẾP <Icon name="chevronRight" size={15} />
                </button>
              </div>

              <div className="lms-rail-tabs" role="tablist">
                {["Giáo trình", "Thông tin lớp", "Tài liệu"].map((item) => (
                  <button
                    type="button"
                    key={item}
                    role="tab"
                    aria-selected={railTab === item}
                    className={railTab === item ? "active" : ""}
                    onClick={() => setRailTab(item)}
                  >
                    {item}
                  </button>
                ))}
              </div>

              {railTab === "Giáo trình" ? (
                <div className="lms-lesson-group">
                  <button
                    type="button"
                    className="lms-lesson-group-heading"
                    onClick={() => setLessonGroupOpen(!lessonGroupOpen)}
                    aria-expanded={lessonGroupOpen}
                  >
                    <strong>Danh sách bài tập</strong>
                    <span>{classAssignments.length} bài</span>
                    <Icon name={lessonGroupOpen ? "chevronUp" : "chevron"} size={16} />
                  </button>
                  {lessonGroupOpen && (
                    <div className="lms-lesson-list">
                      {classAssignments.length === 0 ? (
                        <div className="lms-no-courses">Chưa có bài tập nào.</div>
                      ) : (
                        classAssignments.map((assign, index) => (
                          <button
                            type="button"
                            key={assign.id}
                            className={`lms-lesson-item ${
                              activeAssignmentIndex === index ? "selected" : ""
                            }`}
                            onClick={() => selectLesson(index)}
                          >
                            <span>
                              <strong>{index + 1}. {assign.title}</strong>
                              <br />
                              <small style={{ color: "#64748b" }}>
                                Hạn: {formatDateTime(assign.dueDate)}
                              </small>
                            </span>
                            <Icon name={assign.submission ? "check" : "play"} size={16} />
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>
              ) : railTab === "Thông tin lớp" ? (
                <div className="lms-lesson-group" style={{ padding: 16, fontSize: 13 }}>
                  <p style={{ margin: "0 0 8px" }}>
                    <strong>Giáo viên:</strong> {selectedCourse.teacherName}
                  </p>
                  <p style={{ margin: "0 0 8px" }}>
                    <strong>Môn học:</strong> {selectedCourse.classroom.subject}
                  </p>
                  <p style={{ margin: 0 }}>
                    <strong>Mô tả:</strong>{" "}
                    {selectedCourse.classroom.description || "Lớp học Smart Lotus"}
                  </p>
                </div>
              ) : (
                <div className="lms-lesson-group" style={{ padding: 16, fontSize: 13, color: "#64748b" }}>
                  Chưa có tài liệu đính kèm trong lớp học này.
                </div>
              )}
            </aside>
          )}
        </div>
      </div>
    );
  }

  // Render View 1: Main LMS Dashboard (Courses + Exams + Schedule)
  return (
    <div className="lms-classroom-root lms-classroom-stack">
      {/* Top Student ID & Join Code Utility Row */}
      <section className="lms-utility-bar">
        <div className="lms-utility-card">
          <div>
            <span className="lms-utility-kicker">Mã ID học sinh</span>
            <div className="lms-utility-code">{studentCode || (loading ? "Đang tải mã..." : "Chưa có mã")}</div>
            <p className="lms-utility-sub">Chia sẻ mã này với giáo viên để được mời vào lớp.</p>
          </div>
          <button
            type="button"
            className="lms-utility-btn"
            onClick={() => void copyStudentCode()}
            disabled={!studentCode}
          >
            <Icon name="copy" size={15} />
            <span>Sao chép mã</span>
          </button>
        </div>

        <div className="lms-utility-card">
          <div>
            <span className="lms-utility-kicker">Tham gia lớp mới</span>
            <strong style={{ display: "block", marginTop: 3, fontSize: 16 }}>Nhập mã lớp học</strong>
            <p className="lms-utility-sub">Nhập mã do giáo viên cung cấp để tham gia ngay.</p>
          </div>
          <form className="lms-join-form" onSubmit={(event) => void joinClass(event)}>
            <input
              type="text"
              value={joinCode}
              onChange={(event) => setJoinCode(event.target.value.toUpperCase())}
              maxLength={12}
              placeholder="VD: A1B2C3D4E5"
              aria-label="Mã lớp"
            />
            <button type="submit" className="lms-utility-btn primary" disabled={joining}>
              <Icon name="plus" size={15} />
              <span>{joining ? "Đang tham gia..." : "Tham gia lớp"}</span>
            </button>
          </form>
        </div>
      </section>

      {invitations.map((invitation) => (
        <section className="lms-invite-banner" key={invitation.id} role="alert" aria-live="polite">
          <div>
            <span className="lms-utility-kicker">Lời mời vào lớp</span>
            <strong style={{ display: "block", fontSize: 15, marginTop: 2 }}>
              {invitation.teacherName} mời bạn vào {invitation.classroomName} ({invitation.classroomLabel})
            </strong>
            <p className="lms-utility-sub">
              Môn {invitation.subject}. Chấp nhận để xem lớp và các bài tập được giao.
            </p>
          </div>
          <div className="lms-invite-actions">
            <button
              type="button"
              className="lms-utility-btn"
              onClick={() => void respondToInvite(invitation, "declined")}
            >
              Từ chối
            </button>
            <button
              type="button"
              className="lms-utility-btn primary"
              onClick={() => void respondToInvite(invitation, "accepted")}
            >
              Chấp nhận
            </button>
          </div>
        </section>
      ))}

      {error && (
        <p className="lms-feedback-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="lms-feedback-status" role="status">
          {notice}
        </p>
      )}

      {/* Main Courses Panel (matching website-cloning-request Dashboard) */}
      <section className="lms-dashboard-panel lms-courses-panel" id="lms-courses" aria-label="Lớp học của tôi">
        <div className="lms-orange-tabs">
          <div className="lms-orange-tabs-scroll" role="tablist">
            {[
              { id: "all", label: "Toàn bộ lớp học" },
              { id: "active", label: "Lớp cần làm bài" },
              { id: "online", label: "Lớp học tham gia" },
              { id: "extra", label: "Lớp bồi dưỡng & nâng cao" },
              { id: "favorites", label: "Lớp yêu thích" },
            ].map((tab) => (
              <button
                type="button"
                key={tab.id}
                role="tab"
                aria-selected={categoryTab === tab.id}
                className={`lms-orange-tab ${categoryTab === tab.id ? "lms-orange-tab-active" : ""}`}
                onClick={() => setCategoryTab(tab.id as CategoryTab)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="lms-tab-search">
            {courseSearchOpen && (
              <input
                autoFocus
                value={courseSearch}
                onChange={(e) => setCourseSearch(e.target.value)}
                placeholder="Tìm kiếm lớp, môn, giáo viên..."
                aria-label="Tìm kiếm lớp học"
              />
            )}
            <button
              type="button"
              onClick={() => {
                setCourseSearchOpen((open) => !open);
                if (courseSearchOpen) setCourseSearch("");
              }}
              aria-label={courseSearchOpen ? "Đóng tìm kiếm" : "Tìm kiếm lớp học"}
            >
              <Icon name={courseSearchOpen ? "close" : "search"} size={20} />
            </button>
          </div>
        </div>

        <div className="lms-filter-buttons">
          {(
            [
              { id: "all", label: "Tất cả" },
              { id: "started", label: "Đã bắt đầu" },
              { id: "not-started", label: "Chưa bắt đầu" },
              { id: "completed", label: "Đã hoàn thành" },
            ] as Array<{ id: CourseStatusFilter; label: string }>
          ).map((filter) => (
            <button
              type="button"
              key={filter.id}
              className={`lms-filter-button ${statusFilter === filter.id ? "lms-filter-active" : ""}`}
              onClick={() => setStatusFilter(filter.id)}
              aria-pressed={statusFilter === filter.id}
            >
              <span>{filter.label}</span>
              <span className={`lms-filter-count lms-count-${filter.id}`}>
                {statusCounts[filter.id]}
              </span>
            </button>
          ))}
        </div>

        {categoryTab === "favorites" && (
          <div className="lms-favorites-heading">Lớp học yêu thích</div>
        )}

        {loading ? (
          <div className="lms-no-courses">Đang tải danh sách lớp học...</div>
        ) : filteredCourses.length > 0 ? (
          <div className="lms-course-list">
            {filteredCourses.map((item) => {
              const cid = item.classroom.id;
              const isFav = favorites.includes(cid);
              const openOnKeyboard = (event: KeyboardEvent<HTMLElement>) => {
                if (event.target !== event.currentTarget) return;
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  openCourseDetail(item);
                }
              };

              return (
                <article
                  key={cid}
                  className="lms-course-card"
                  role="link"
                  tabIndex={0}
                  onClick={() => openCourseDetail(item)}
                  onKeyDown={openOnKeyboard}
                  aria-label={`Xem lớp ${item.classroom.name}`}
                >
                  <div className="lms-course-visual">
                    <div className="lms-course-thumb">
                      <img src="/images/course-original.png" alt={item.classroom.name} />
                      <button
                        type="button"
                        className={`lms-thumb-favorite ${isFav ? "is-favorite" : ""}`}
                        onClick={(event) => {
                          event.stopPropagation();
                          toggleFavorite(cid);
                        }}
                        aria-label={isFav ? "Bỏ khỏi mục yêu thích" : "Thêm vào mục yêu thích"}
                      >
                        <Icon name="heart" size={18} fill={isFav ? "currentColor" : "none"} />
                      </button>
                      <span
                        className={`lms-thumb-play ${item.pendingCount > 0 ? "lms-thumb-play-visible" : ""}`}
                        aria-hidden="true"
                      >
                        <Icon name="play" size={24} />
                      </span>
                      <span className="lms-thumb-category">
                        {item.classroom.subject || "Toán"}
                      </span>
                      <span className={`lms-thumb-status ${item.pendingCount > 0 ? "required" : ""}`}>
                        {item.pendingCount > 0
                          ? `${item.pendingCount} bài cần làm`
                          : item.status === "completed" && item.assignments.length > 0
                            ? "Hoàn thành"
                            : "Đang mở"}
                      </span>
                    </div>

                    <div className="lms-course-card-progress">
                      <div className="lms-course-statistics">
                        <div className="lms-course-stat" title="Thời lượng dự kiến">
                          <Icon name="clock" size={15} />
                          <span>{item.totalMinutes} p</span>
                        </div>
                        <div className="lms-course-stat" title="Số học sinh">
                          <Icon name="users" size={15} />
                          <span>{item.studentCount} HS</span>
                        </div>
                        <div className="lms-course-stat" title="Số bài tập">
                          <Icon name="book" size={15} />
                          <span>{item.assignments.length}</span>
                        </div>
                        <div className="lms-course-stat" title="Đánh giá của bạn">
                          <Icon name="star" size={15} />
                          <span>{ratingsByClass[cid] || 0}/5</span>
                        </div>
                      </div>
                      <div className="lms-course-progress-track" aria-label={`Tiến độ ${item.progress}%`}>
                        <div
                          className="lms-course-progress-fill"
                          style={{ width: `${item.progress}%` }}
                        />
                      </div>
                      <span className="lms-course-progress-label">{item.progress}%</span>
                    </div>
                  </div>

                  <div className="lms-course-card-info">
                    <h3>{item.classroom.name}</h3>
                    <div className="lms-course-meta">
                      <div className="lms-meta-item">
                        <span>Mã lớp:</span>
                        <p>{item.code || item.classroom.label}</p>
                      </div>
                      <div className="lms-meta-item">
                        <span>Mã trường:</span>
                        <p>{item.schoolCode || "Smart Lotus"}</p>
                      </div>
                      <div className="lms-meta-item">
                        <span>Trạng thái:</span>
                        <p>
                          {item.pendingCount > 0
                            ? `${item.pendingCount} bài cần làm`
                            : item.assignments.length > 0
                              ? "Đã hoàn thành"
                              : "Chưa có bài"}
                        </p>
                      </div>
                      <div className="lms-meta-item">
                        <span>Môn học:</span>
                        <p>{item.classroom.subject || "Toán"}</p>
                      </div>
                      <div className="lms-meta-item">
                        <span>Sĩ số lớp:</span>
                        <p>{item.studentCount} học sinh</p>
                      </div>
                      <div className="lms-meta-item">
                        <span>Giảng viên:</span>
                        <p>{item.teacherName}</p>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="lms-no-courses">
            {classrooms.length === 0
              ? "Bạn chưa tham gia lớp học nào. Hãy nhập mã lớp ở phía trên."
              : "Không có lớp học nào phù hợp với bộ lọc hiện tại."}
          </div>
        )}
      </section>

      {/* Exam & Assignments Panel */}
      <section className="lms-dashboard-panel lms-exam-panel" id="lms-exams" aria-label="Bài tập & Đề thi">
        <div className="lms-orange-tabs">
          <div className="lms-orange-tabs-scroll" role="tablist">
            {[
              { id: "all", label: "Tất cả Bài tập & Đề thi" },
              { id: "adaptive", label: "Bài tập cá nhân hóa AI" },
              { id: "standard", label: "Bài tập chung theo lớp" },
            ].map((tab) => (
              <button
                type="button"
                key={tab.id}
                role="tab"
                aria-selected={examTab === tab.id}
                className={`lms-orange-tab ${examTab === tab.id ? "lms-orange-tab-active" : ""}`}
                onClick={() => setExamTab(tab.id as ExamTab)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="lms-tab-search">
            {examSearchOpen && (
              <input
                autoFocus
                value={examSearch}
                onChange={(e) => setExamSearch(e.target.value)}
                placeholder="Tìm bài tập..."
                aria-label="Tìm bài tập"
              />
            )}
            <button
              type="button"
              onClick={() => {
                setExamSearchOpen((open) => !open);
                if (examSearchOpen) setExamSearch("");
              }}
              aria-label={examSearchOpen ? "Đóng tìm bài tập" : "Tìm bài tập"}
            >
              <Icon name={examSearchOpen ? "close" : "search"} size={20} />
            </button>
          </div>
        </div>

        <div className="lms-filter-buttons">
          {(
            [
              { id: "all", label: "Tất cả" },
              { id: "pending", label: "Chưa bắt đầu" },
              { id: "completed", label: "Đã hoàn thành" },
            ] as Array<{ id: ExamStatusFilter; label: string }>
          ).map((filter) => (
            <button
              type="button"
              key={filter.id}
              className={`lms-filter-button ${examStatusFilter === filter.id ? "lms-filter-active" : ""}`}
              onClick={() => setExamStatusFilter(filter.id)}
              aria-pressed={examStatusFilter === filter.id}
            >
              <span>{filter.label}</span>
              <span
                className={`lms-filter-count ${
                  filter.id === "pending"
                    ? "lms-count-not-started"
                    : filter.id === "completed"
                      ? "lms-count-completed"
                      : ""
                }`}
              >
                {examCounts[filter.id]}
              </span>
            </button>
          ))}
        </div>

        <div className="lms-exam-list">
          {filteredExams.length === 0 ? (
            <div className="lms-no-courses">Chưa có bài tập hoặc đề thi nào trong mục này.</div>
          ) : (
            filteredExams.map((assign) => (
              <div className="lms-exam-row" key={assign.id}>
                <div>
                  <strong>{assign.title}</strong>
                  <small>
                    {assign.classroom?.name ? `${assign.classroom.name} · ` : ""}
                    {assign.topic || "Bài tập"} · Hạn nộp: {formatDateTime(assign.dueDate)}
                    {assign.isAdaptive ? " · Cá nhân hóa AI" : ""}
                  </small>
                </div>
                {assign.submission ? (
                  <span className="lms-exam-done">
                    <Icon name="check" size={14} />
                    Đã nộp ({assign.submission.correctAnswers}/{assign.submission.totalQuestions})
                  </span>
                ) : (
                  <button
                    type="button"
                    className="lms-utility-btn primary"
                    disabled={!assign.questions?.length}
                    onClick={() => onStartAssignment(assign)}
                  >
                    <Icon name="play" size={14} />
                    <span>Làm bài</span>
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </section>

      {/* Schedule Panel */}
      <section className="lms-dashboard-panel lms-schedule-panel" id="lms-schedule" aria-label="Lịch học và hạn nộp">
        <div className="lms-schedule-heading">
          <h2>LỊCH HỌC &amp; HẠN NỘP BÀI</h2>
          <div className="lms-schedule-view-toggle">
            <button
              type="button"
              className={scheduleDisplay === "agenda" ? "selected" : ""}
              onClick={() => setScheduleDisplay("agenda")}
            >
              Agenda
            </button>
            <button
              type="button"
              className={scheduleDisplay === "calendar" ? "selected" : ""}
              onClick={() => setScheduleDisplay("calendar")}
            >
              Lịch học
            </button>
          </div>
        </div>

        <div className="lms-schedule-sort">
          <label htmlFor="lms-schedule-period">Sắp xếp theo:</label>
          <select
            id="lms-schedule-period"
            value={schedulePeriod}
            onChange={(e) => setSchedulePeriod(e.target.value as "week" | "month" | "day")}
          >
            <option value="week">Theo tuần</option>
            <option value="month">Theo tháng</option>
            <option value="day">Theo ngày</option>
          </select>
        </div>

        <div className="lms-schedule-date-row">
          <strong>{dateLabel}</strong>
          <div className="lms-schedule-controls">
            <button
              type="button"
              className="lms-today-button"
              onClick={() => setScheduleDate(new Date())}
            >
              Hôm nay
            </button>
            <span className="lms-schedule-arrows">
              <button
                type="button"
                onClick={() => moveScheduleDate(-1)}
                aria-label="Thời gian trước"
              >
                <Icon name="chevronLeft" size={18} />
              </button>
              <button
                type="button"
                onClick={() => moveScheduleDate(1)}
                aria-label="Thời gian tiếp theo"
              >
                <Icon name="chevronRight" size={18} />
              </button>
            </span>
          </div>
        </div>

        {scheduleDisplay === "calendar" ? (
          <div className="lms-schedule-body lms-calendar-grid">
            {weekDays.map((col) => (
              <div className="lms-calendar-col" key={col.label}>
                <div className="lms-calendar-col-head">
                  {col.label} ({col.day.getDate()}/{col.day.getMonth() + 1})
                </div>
                {col.assignments.map((assign) => (
                  <button
                    type="button"
                    key={assign.id}
                    className="lms-calendar-chip"
                    onClick={() => {
                      if (!assign.submission && assign.questions?.length) {
                        onStartAssignment(assign);
                      }
                    }}
                  >
                    {assign.title}
                  </button>
                ))}
              </div>
            ))}
          </div>
        ) : (
          <div className="lms-schedule-body">
            {assignments.length === 0 ? (
              <div className="lms-no-courses">Chưa có lịch hạn nộp bài tập nào.</div>
            ) : (
              <div className="lms-agenda-list">
                {assignments.map((assign) => (
                  <div className="lms-agenda-item" key={assign.id}>
                    <div>
                      <strong style={{ fontSize: 14 }}>{assign.title}</strong>
                      <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>
                        Hạn: {formatDateTime(assign.dueDate)}
                        {assign.classroom?.name ? ` · ${assign.classroom.name}` : ""}
                      </div>
                    </div>
                    {assign.submission ? (
                      <span className="lms-exam-done">Đã nộp</span>
                    ) : (
                      <button
                        type="button"
                        className="lms-utility-btn primary"
                        disabled={!assign.questions?.length}
                        onClick={() => onStartAssignment(assign)}
                      >
                        Làm bài
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
