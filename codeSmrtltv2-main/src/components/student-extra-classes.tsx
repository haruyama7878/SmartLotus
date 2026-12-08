"use client";

import { useEffect, useMemo, useState } from "react";
import { Icon } from "./icons";
import { smartLotusApi, type ExtraClassTeacher, type ExtraClassroom } from "@/lib/api";

type FilterTab = "all" | "joined" | "toan" | "tieng-viet" | "tieng-anh" | "stem";

const AVATAR_GRADIENTS = [
  "from-violet-600 to-indigo-600",
  "from-purple-600 to-fuchsia-600",
  "from-blue-600 to-cyan-600",
  "from-emerald-600 to-teal-600",
  "from-rose-600 to-pink-600",
  "from-amber-500 to-orange-600",
];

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
      if (s.includes("nâng cao") || s.includes("stem")) {
        return "from-emerald-600 via-teal-600 to-indigo-700";
      }
      if (s.includes("tư duy")) return "from-purple-600 via-violet-600 to-fuchsia-600";
      return "from-violet-600 via-purple-600 to-indigo-700";
    }
  }
}

function getBannerGradientForColor(color?: string, subject?: string) {
  return getCardHeaderGradient(color, subject);
}

export default function StudentExtraClasses({ onToast }: { onToast: (msg: string) => void }) {
  const [teachers, setTeachers] = useState<ExtraClassTeacher[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [activeFilter, setActiveFilter] = useState<FilterTab>("all");
  const [selectedSchool, setSelectedSchool] = useState("all");
  const [viewMode, setViewMode] = useState<"grid" | "compact">("grid");
  const [requestingClassId, setRequestingClassId] = useState<string | null>(null);

  const [detailTarget, setDetailTarget] = useState<{
    teacher: ExtraClassTeacher;
    cls: ExtraClassroom;
  } | null>(null);
  const [teacherProfileTarget, setTeacherProfileTarget] = useState<ExtraClassTeacher | null>(null);
  const [isCodeModalOpen, setIsCodeModalOpen] = useState(false);
  const [inviteCode, setInviteCode] = useState("");
  const [codeError, setCodeError] = useState("");
  const [joiningByCode, setJoiningByCode] = useState(false);
  const [isHowItWorksOpen, setIsHowItWorksOpen] = useState(false);

  async function refreshExtraClasses() {
    const data = await smartLotusApi.getExtraClasses();
    setTeachers(data.teachers);
    setError("");
  }

  useEffect(() => {
    let active = true;
    void smartLotusApi
      .getExtraClasses()
      .then((data) => {
        if (!active) return;
        setTeachers(data.teachers);
        setError("");
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Không thể tải danh sách lớp học thêm");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function handleRequestJoin(teacherName: string, classroomId: string, classroomName: string) {
    setRequestingClassId(classroomId);
    try {
      const res = await smartLotusApi.requestToJoinExtraClass(classroomId);
      onToast(res.message || `Đã gửi yêu cầu vào lớp ${classroomName} của ${teacherName}!`);
      setTeachers((curr) =>
        curr.map((t) => ({
          ...t,
          classrooms: t.classrooms.map((c) =>
            c.id === classroomId ? { ...c, requestStatus: "pending" as const } : c
          ),
        }))
      );
      setDetailTarget((curr) =>
        curr && curr.cls.id === classroomId
          ? { ...curr, cls: { ...curr.cls, requestStatus: "pending" } }
          : curr
      );
    } catch (err: unknown) {
      onToast(err instanceof Error ? err.message : "Không thể gửi yêu cầu xin vào lớp");
    } finally {
      setRequestingClassId(null);
    }
  }

  async function handleJoinByCode(event: React.FormEvent) {
    event.preventDefault();
    const cleaned = inviteCode.trim().toUpperCase();
    if (!cleaned) {
      setCodeError("Vui lòng nhập mã lớp do thầy cô cung cấp.");
      return;
    }
    setJoiningByCode(true);
    setCodeError("");
    try {
      const res = await smartLotusApi.joinClassroom(cleaned);
      setInviteCode("");
      setIsCodeModalOpen(false);
      onToast(`Đã tham gia lớp ${res.classroom.name} thành công!`);
      await refreshExtraClasses();
    } catch (err: unknown) {
      setCodeError(err instanceof Error ? err.message : "Không tìm thấy mã lớp hợp lệ");
    } finally {
      setJoiningByCode(false);
    }
  }

  const schoolsList = useMemo(() => {
    const set = new Set<string>();
    teachers.forEach((t) => {
      const school = t.school?.trim();
      if (school) set.add(school);
    });
    return Array.from(set);
  }, [teachers]);

  const totalClassesCount = useMemo(
    () => teachers.reduce((sum, t) => sum + t.classrooms.length, 0),
    [teachers]
  );

  const joinedClassesCount = useMemo(
    () =>
      teachers.reduce(
        (sum, t) => sum + t.classrooms.filter((c) => c.membershipStatus === "joined").length,
        0
      ),
    [teachers]
  );

  const filteredTeachers = useMemo(() => {
    const query = search.trim().toLowerCase();
    return teachers
      .map((teacher) => {
        const schoolMatches = selectedSchool === "all" || (teacher.school || "").trim() === selectedSchool;
        if (!schoolMatches) {
          return { ...teacher, classrooms: [] as ExtraClassroom[], include: false };
        }

        const matchingClasses = teacher.classrooms.filter((cls) => {
          if (activeFilter === "joined" && cls.membershipStatus !== "joined") return false;
          const subj = cls.subject.toLowerCase();
          if (activeFilter === "toan" && !subj.includes("toán")) return false;
          if (activeFilter === "tieng-viet" && !subj.includes("tiếng việt") && !subj.includes("văn")) {
            return false;
          }
          if (activeFilter === "tieng-anh" && !subj.includes("anh") && !subj.includes("english")) {
            return false;
          }
          if (
            activeFilter === "stem" &&
            !subj.includes("stem") &&
            !subj.includes("robot") &&
            !subj.includes("khoa")
          ) {
            return false;
          }

          if (!query) return true;
          return (
            cls.name.toLowerCase().includes(query) ||
            cls.label.toLowerCase().includes(query) ||
            cls.subject.toLowerCase().includes(query) ||
            (cls.description || "").toLowerCase().includes(query) ||
            teacher.displayName.toLowerCase().includes(query) ||
            teacher.email.toLowerCase().includes(query) ||
            (teacher.school || "").toLowerCase().includes(query)
          );
        });

        const teacherTextMatch =
          !query ||
          teacher.displayName.toLowerCase().includes(query) ||
          teacher.email.toLowerCase().includes(query) ||
          (teacher.school || "").toLowerCase().includes(query);

        const include =
          matchingClasses.length > 0 ||
          (teacher.classrooms.length === 0 && teacherTextMatch && activeFilter === "all");

        return {
          ...teacher,
          classrooms: matchingClasses,
          include,
        };
      })
      .filter((t) => t.include);
  }, [activeFilter, search, selectedSchool, teachers]);

  const totalResultsCount = useMemo(
    () => filteredTeachers.reduce((sum, t) => sum + t.classrooms.length, 0),
    [filteredTeachers]
  );

  const filterPills: Array<{ id: FilterTab; label: string; icon: "sparkles" | "check" | "target" | "book" }> = [
    { id: "all", label: "Tất cả lớp", icon: "sparkles" },
    { id: "joined", label: "Lớp của tôi", icon: "check" },
    { id: "toan", label: "Toán tư duy & Nâng cao", icon: "target" },
    { id: "tieng-viet", label: "Tiếng Việt & Chữ đẹp", icon: "book" },
    { id: "tieng-anh", label: "Tiếng Anh", icon: "book" },
    { id: "stem", label: "STEM & Khoa học", icon: "sparkles" },
  ];

  return (
    <div className="space-y-6">
      {/* Bold Bento Hero Banner matching Classrooms */}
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
              <Icon name="sparkles" size={14} className="text-amber-300" />
              <span>Khám phá lớp học thêm</span>
            </div>

            <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-white leading-tight">
              Lớp học thêm &amp; Thầy cô giáo
            </h1>

            <p className="text-sm sm:text-[15px] text-violet-100/90 leading-relaxed max-w-xl">
              Tìm kiếm giáo viên trong trường, khám phá các câu lạc bộ bồi dưỡng tư duy và gửi yêu cầu xin tham gia lớp nhanh chóng.
            </p>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setCodeError("");
                  setIsCodeModalOpen(true);
                }}
                className="inline-flex items-center gap-2 rounded-2xl bg-white px-5 py-3 text-xs sm:text-sm font-extrabold text-violet-700 shadow-lg transition-all hover:-translate-y-0.5 hover:bg-violet-50 cursor-pointer"
              >
                <Icon name="key" size={16} />
                <span>Nhập mã mời lớp học</span>
              </button>

              <button
                type="button"
                onClick={() => setIsHowItWorksOpen(true)}
                className="inline-flex items-center gap-2 rounded-2xl bg-white/15 px-4 py-3 text-xs font-bold text-white backdrop-blur-md border border-white/25 transition-all hover:bg-white/25 cursor-pointer"
              >
                <Icon name="help" size={15} />
                <span>Hướng dẫn xin vào lớp</span>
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
              <div className="text-2xl font-black text-white">{totalClassesCount}</div>
              <div className="text-[11px] font-semibold text-violet-100/85 mt-0.5">Lớp đang mở</div>
            </button>

            <div className="rounded-2xl bg-white/14 backdrop-blur-xl border border-white/25 p-4 text-left">
              <div className="w-8 h-8 rounded-xl bg-sky-400/25 flex items-center justify-center mb-2.5">
                <Icon name="users" size={16} className="text-sky-200" />
              </div>
              <div className="text-2xl font-black text-white">{teachers.length}</div>
              <div className="text-[11px] font-semibold text-violet-100/85 mt-0.5">Thầy cô</div>
            </div>

            <button
              type="button"
              onClick={() => setActiveFilter((prev) => (prev === "joined" ? "all" : "joined"))}
              className="rounded-2xl bg-white/14 backdrop-blur-xl border border-white/25 p-4 text-left hover:bg-white/20 transition-all cursor-pointer"
            >
              <div className="w-8 h-8 rounded-xl bg-amber-400/25 flex items-center justify-center mb-2.5">
                <Icon name="trophy" size={16} className="text-amber-200" />
              </div>
              <div className="text-2xl font-black text-white">{joinedClassesCount}</div>
              <div className="text-[11px] font-semibold text-violet-100/85 mt-0.5">Đã tham gia</div>
            </button>
          </div>
        </div>
      </section>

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
              placeholder="Tìm theo tên thầy cô, tên lớp học, môn học hoặc trường..."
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
            {schoolsList.length > 0 && (
              <select
                value={selectedSchool}
                onChange={(e) => setSelectedSchool(e.target.value)}
                aria-label="Lọc theo trường"
                className="h-11 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 pr-8 text-xs font-bold text-slate-700 focus:bg-white focus:border-violet-500 focus:outline-none"
              >
                <option value="all">Tất cả các trường</option>
                {schoolsList.map((school) => (
                  <option key={school} value={school}>
                    {school}
                  </option>
                ))}
              </select>
            )}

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
              </button>
            );
          })}

          <div className="ml-auto hidden text-xs font-medium text-slate-400 md:block shrink-0 pl-2">
            Tìm thấy <span className="font-bold text-violet-700">{totalResultsCount}</span> lớp học
          </div>
        </div>
      </section>

      {error && (
        <p className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700" role="alert">
          {error}
        </p>
      )}

      {/* Teacher Showcase Panels */}
      {loading ? (
        <div className="rounded-3xl border border-slate-200/80 bg-white px-6 py-14 text-center text-slate-500">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-100 text-violet-600">
            <Icon name="sparkles" size={22} />
          </div>
          <p className="text-sm font-semibold">Đang tải danh sách giáo viên &amp; lớp học thêm...</p>
        </div>
      ) : filteredTeachers.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-slate-300 bg-white p-12 text-center shadow-xs">
          <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-violet-50 text-violet-500 mb-4">
            <Icon name="school" size={30} />
          </div>
          <h3 className="text-lg font-bold text-slate-800 mb-1">
            {search || activeFilter !== "all" || selectedSchool !== "all"
              ? "Không tìm thấy lớp học hoặc thầy cô phù hợp"
              : "Chưa có giáo viên nào mở lớp"}
          </h3>
          <p className="max-w-md text-xs sm:text-sm text-slate-500 mb-5 leading-relaxed">
            {search || activeFilter !== "all" || selectedSchool !== "all"
              ? "Hãy thử xóa bớt bộ lọc tìm kiếm hoặc gõ tên thầy cô khác nhé!"
              : "Danh sách giáo viên đăng ký tài khoản trên hệ thống sẽ xuất hiện tại đây."}
          </p>
          {(search || activeFilter !== "all" || selectedSchool !== "all") && (
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setActiveFilter("all");
                setSelectedSchool("all");
              }}
              className="flex items-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:from-violet-700 hover:to-indigo-700 cursor-pointer"
            >
              <span>Đặt lại tất cả bộ lọc</span>
              <Icon name="arrow" size={15} />
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {filteredTeachers.map((teacher) => {
            const avatarGradient = avatarGradientFor(teacher.id);
            const openClassesCount = teacher.classrooms.length;

            return (
              <section
                key={teacher.id}
                className="overflow-hidden rounded-[28px] border border-violet-100/90 bg-white shadow-[0_12px_36px_-10px_rgba(65,45,105,0.08)]"
              >
                {/* Teacher Header Banner */}
                <div className="flex flex-col gap-4 border-b border-slate-100 bg-gradient-to-r from-violet-50/70 via-indigo-50/35 to-white p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
                  <div className="flex items-start sm:items-center gap-4">
                    <div className="relative shrink-0">
                      {teacher.avatarUrl ? (
                        <img
                          src={teacher.avatarUrl}
                          alt={teacher.displayName}
                          className="h-14 w-14 rounded-2xl object-cover ring-4 ring-white shadow-md"
                        />
                      ) : (
                        <div
                          className={`flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br ${avatarGradient} text-lg font-black text-white shadow-md ring-4 ring-white`}
                        >
                          {teacher.avatar || getInitials(teacher.displayName)}
                        </div>
                      )}
                      <span
                        className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-violet-600 text-white ring-2 ring-white"
                        title="Giáo viên Smart Lotus"
                      >
                        <Icon name="check" size={11} />
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setTeacherProfileTarget(teacher)}
                          className="text-lg font-extrabold text-slate-900 hover:text-violet-700 transition-colors text-left cursor-pointer"
                        >
                          {teacher.displayName}
                        </button>

                        <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2.5 py-0.5 text-[11px] font-bold text-violet-700 border border-violet-200/70">
                          <Icon name="sparkles" size={11} />
                          Giáo viên Smart Lotus
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                        <span className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-slate-200/80 px-2.5 py-1 font-medium">
                          <Icon name="mail" size={13} className="text-violet-500" />
                          <span>{teacher.email}</span>
                        </span>

                        {teacher.school && (
                          <span className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-slate-200/80 px-2.5 py-1 font-medium">
                            <Icon name="school" size={13} className="text-indigo-500" />
                            <span>{teacher.school}</span>
                          </span>
                        )}

                        {teacher.province && (
                          <span className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-slate-200/80 px-2.5 py-1 font-medium">
                            <Icon name="mapPin" size={13} className="text-rose-500" />
                            <span>{teacher.province}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-2.5 pt-2 lg:pt-0">
                    <div className="rounded-2xl bg-white border border-slate-200/80 px-4 py-2 text-xs font-bold text-slate-700 shadow-2xs">
                      <span className="text-violet-700 font-extrabold mr-1">{openClassesCount}</span>
                      <span>lớp đang mở</span>
                    </div>

                    <button
                      type="button"
                      onClick={() => setTeacherProfileTarget(teacher)}
                      className="flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:from-violet-700 hover:to-indigo-700 transition-all cursor-pointer"
                    >
                      <span>Xem hồ sơ</span>
                      <Icon name="arrow" size={14} />
                    </button>
                  </div>
                </div>

                {/* Classes Grid / List */}
                <div className="p-5 sm:p-6 bg-slate-50/40">
                  {openClassesCount > 0 ? (
                    viewMode === "compact" ? (
                      <div className="space-y-3">
                        {teacher.classrooms.map((cls) => {
                          const isJoined = cls.membershipStatus === "joined";
                          const isPending = cls.requestStatus === "pending";
                          const isDeclined = cls.requestStatus === "declined";
                          const isRequesting = requestingClassId === cls.id;

                          return (
                            <div
                              key={cls.id}
                              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs hover:border-violet-300 transition-all"
                            >
                              <div className="flex items-center gap-3.5 min-w-0">
                                <div
                                  onClick={() => setDetailTarget({ teacher, cls })}
                                  className={`w-12 h-12 rounded-2xl bg-gradient-to-br ${getCardHeaderGradient(
                                    cls.color,
                                    cls.subject
                                  )} text-white font-black text-sm flex items-center justify-center shrink-0 cursor-pointer`}
                                >
                                  {cls.label || cls.name.slice(0, 2).toUpperCase()}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <h4
                                      onClick={() => setDetailTarget({ teacher, cls })}
                                      className="text-sm font-extrabold text-slate-900 hover:text-violet-700 cursor-pointer truncate"
                                    >
                                      {cls.name}
                                    </h4>
                                    <span className="rounded-lg bg-violet-50 border border-violet-200 px-2 py-0.5 text-[10.5px] font-bold text-violet-700">
                                      {cls.subject}
                                    </span>
                                  </div>
                                  <div className="text-xs text-slate-500 mt-0.5 truncate">
                                    Sĩ số: <b className="text-slate-700">{cls.studentCount}</b> học sinh
                                    {cls.description ? ` · ${cls.description}` : ""}
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => setDetailTarget({ teacher, cls })}
                                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600 hover:border-violet-300 hover:text-violet-700 cursor-pointer"
                                >
                                  Chi tiết
                                </button>
                                {isJoined ? (
                                  <span className="inline-flex items-center gap-1 rounded-xl bg-emerald-100 px-3 py-2 text-xs font-bold text-emerald-700">
                                    <Icon name="check" size={14} /> Đã tham gia
                                  </span>
                                ) : isPending ? (
                                  <span className="inline-flex items-center gap-1 rounded-xl bg-amber-100 px-3 py-2 text-xs font-bold text-amber-800">
                                    <Icon name="hourglass" size={14} /> Chờ duyệt
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isRequesting}
                                    onClick={() => void handleRequestJoin(teacher.displayName, cls.id, cls.name)}
                                    className="rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:from-violet-700 hover:to-indigo-700 cursor-pointer disabled:opacity-60"
                                  >
                                    {isRequesting ? "Đang gửi..." : isDeclined ? "Gửi lại" : "Xin vào lớp"}
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 items-stretch">
                        {teacher.classrooms.map((cls) => {
                          const isJoined = cls.membershipStatus === "joined";
                          const isPending = cls.requestStatus === "pending";
                          const isDeclined = cls.requestStatus === "declined";
                          const isRequesting = requestingClassId === cls.id;
                          const estimatedCapacity = Math.max(cls.studentCount + 5, 30);
                          const fillRatio = Math.min(
                            100,
                            Math.round((cls.studentCount / estimatedCapacity) * 100)
                          );
                          const headerGrad = getCardHeaderGradient(cls.color, cls.subject);

                          return (
                            <article
                              key={cls.id}
                              className="group flex flex-col justify-between overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-[0_8px_24px_-8px_rgba(32,32,56,0.08)] hover:-translate-y-1.5 hover:border-violet-300 hover:shadow-[0_18px_36px_-10px_rgba(109,40,217,0.2)] transition-all duration-300"
                            >
                              <div>
                                {/* Colored Card Header Band matching Classrooms */}
                                <div
                                  onClick={() => setDetailTarget({ teacher, cls })}
                                  className={`relative cursor-pointer bg-gradient-to-br ${headerGrad} px-5 pt-4 pb-6 text-white overflow-hidden`}
                                >
                                  <div className="pointer-events-none absolute -right-8 -top-10 h-28 w-28 rounded-full bg-white/15 transition-transform duration-500 group-hover:scale-110" />
                                  <div className="pointer-events-none absolute right-8 -bottom-10 h-20 w-20 rounded-full bg-white/10" />

                                  <div className="relative z-10 flex items-center justify-between gap-2 mb-3">
                                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 backdrop-blur-md border border-white/25 px-3 py-1 text-[11px] font-bold">
                                      <Icon name="book" size={12} />
                                      <span>{cls.subject}</span>
                                    </span>

                                    {isJoined ? (
                                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/25 border border-emerald-200/40 px-2.5 py-1 text-[11px] font-bold text-white">
                                        <Icon name="check" size={12} />
                                        Đã tham gia
                                      </span>
                                    ) : isPending ? (
                                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-300 text-amber-950 px-2.5 py-1 text-[11px] font-extrabold">
                                        Chờ duyệt
                                      </span>
                                    ) : cls.label ? (
                                      <span className="rounded-full bg-black/20 px-2.5 py-1 text-[11px] font-bold text-white/95">
                                        Lớp {cls.label}
                                      </span>
                                    ) : null}
                                  </div>

                                  <h3 className="relative z-10 text-lg font-extrabold leading-snug text-white line-clamp-2 min-h-[48px] flex items-end">
                                    {cls.name}
                                  </h3>
                                </div>

                                {/* Card Body */}
                                <div className="p-5 space-y-4">
                                  <p className="text-[13px] text-slate-500 leading-relaxed line-clamp-2 min-h-[40px]">
                                    {cls.description?.trim() ||
                                      "Lớp bồi dưỡng kiến thức và rèn luyện kỹ năng cùng giáo viên Smart Lotus."}
                                  </p>

                                  <div className="rounded-2xl bg-slate-50 border border-slate-100 p-3 space-y-2">
                                    <div className="flex items-center justify-between text-xs text-slate-600">
                                      <span className="flex items-center gap-1.5 font-semibold">
                                        <Icon name="users" size={14} className="text-violet-500" />
                                        Sĩ số: <b className="text-slate-900">{cls.studentCount}</b> học sinh
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => setDetailTarget({ teacher, cls })}
                                        className="font-bold text-violet-700 hover:underline cursor-pointer"
                                      >
                                        Chi tiết →
                                      </button>
                                    </div>
                                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/70">
                                      <div
                                        className={`h-full rounded-full transition-all duration-300 ${
                                          isJoined
                                            ? "bg-gradient-to-r from-emerald-500 to-teal-500"
                                            : "bg-gradient-to-r from-violet-600 to-indigo-500"
                                        }`}
                                        style={{ width: `${Math.max(14, fillRatio)}%` }}
                                      />
                                    </div>
                                  </div>
                                </div>
                              </div>

                              {/* Footer Action */}
                              <div className="px-5 pb-5">
                                {isJoined ? (
                                  <button
                                    type="button"
                                    onClick={() => setDetailTarget({ teacher, cls })}
                                    className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-emerald-100/90 hover:bg-emerald-200/80 text-emerald-800 py-3 px-4 text-xs font-bold transition-all cursor-pointer"
                                  >
                                    <Icon name="check" size={15} className="text-emerald-600" />
                                    <span>Đã tham gia lớp</span>
                                  </button>
                                ) : isPending ? (
                                  <div className="flex items-center justify-center gap-2 rounded-2xl bg-amber-50 py-3 px-4 text-xs font-bold text-amber-800 border border-amber-200">
                                    <Icon name="hourglass" size={14} className="text-amber-600" />
                                    <span>Đã gửi yêu cầu · Chờ duyệt</span>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isRequesting}
                                    onClick={() =>
                                      void handleRequestJoin(teacher.displayName, cls.id, cls.name)
                                    }
                                    className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 py-3 px-4 text-xs font-bold text-white shadow-md shadow-violet-200 transition-all hover:from-violet-700 hover:to-indigo-700 active:scale-95 cursor-pointer disabled:opacity-60 disabled:cursor-wait"
                                  >
                                    <Icon name="plus" size={15} />
                                    <span>
                                      {isRequesting
                                        ? "Đang gửi..."
                                        : isDeclined
                                          ? "Gửi lại yêu cầu xin vào"
                                          : "Xin vào lớp"}
                                    </span>
                                  </button>
                                )}
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    )
                  ) : (
                    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white/70 py-10 px-4 text-center">
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-50 text-violet-600 mb-3">
                        <Icon name="sparkles" size={22} className="text-violet-400" />
                      </div>
                      <h4 className="text-sm font-bold text-slate-700 mb-1">
                        Thầy/Cô hiện tại chưa tạo lớp học nào
                      </h4>
                      <p className="max-w-md text-xs text-slate-500 leading-relaxed">
                        Danh sách lớp học mới sẽ hiển thị ngay tại đây khi Thầy/Cô mở lớp trên Smart Lotus.
                      </p>
                    </div>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Teacher Profile Modal */}
      {teacherProfileTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs"
            onClick={() => setTeacherProfileTarget(null)}
          />
          <div className="relative w-full max-w-xl overflow-hidden rounded-3xl bg-white shadow-2xl border border-slate-100 z-10 max-h-[85vh] flex flex-col">
            <div className="relative bg-gradient-to-r from-violet-600 via-indigo-600 to-purple-700 p-6 text-white shrink-0">
              <button
                type="button"
                onClick={() => setTeacherProfileTarget(null)}
                className="absolute top-4 right-4 rounded-xl p-1.5 text-white/80 hover:bg-white/20 hover:text-white transition-colors cursor-pointer"
                aria-label="Đóng"
              >
                <Icon name="close" size={18} />
              </button>

              <div className="flex items-center gap-4">
                {teacherProfileTarget.avatarUrl ? (
                  <img
                    src={teacherProfileTarget.avatarUrl}
                    alt={teacherProfileTarget.displayName}
                    className="h-16 w-16 rounded-2xl object-cover ring-4 ring-white/30 shadow-md"
                  />
                ) : (
                  <div
                    className={`flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br ${avatarGradientFor(
                      teacherProfileTarget.id
                    )} text-xl font-black text-white shadow-md ring-4 ring-white/30`}
                  >
                    {teacherProfileTarget.avatar || getInitials(teacherProfileTarget.displayName)}
                  </div>
                )}

                <div>
                  <h3 className="text-xl font-bold text-white">{teacherProfileTarget.displayName}</h3>
                  <div className="flex items-center gap-2 mt-1.5">
                    <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                      Giáo viên Smart Lotus
                    </span>
                    <span className="text-xs font-semibold text-violet-100">
                      {teacherProfileTarget.classrooms.length} lớp đang mở
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="p-6 overflow-y-auto space-y-5 text-xs text-slate-600">
              <div className="space-y-2 rounded-2xl bg-slate-50 p-4 border border-slate-100">
                {teacherProfileTarget.school && (
                  <div className="flex items-center gap-2 text-slate-700">
                    <Icon name="school" size={16} className="text-violet-600 shrink-0" />
                    <span>
                      Đơn vị: <b>{teacherProfileTarget.school}</b>
                    </span>
                  </div>
                )}
                {teacherProfileTarget.province && (
                  <div className="flex items-center gap-2 text-slate-700">
                    <Icon name="mapPin" size={16} className="text-violet-600 shrink-0" />
                    <span>
                      Khu vực: <b>{teacherProfileTarget.province}</b>
                    </span>
                  </div>
                )}
                <div className="flex items-center gap-2 text-slate-700">
                  <Icon name="mail" size={16} className="text-violet-600 shrink-0" />
                  <span>
                    Email: <b>{teacherProfileTarget.email}</b>
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Các lớp học do Thầy/Cô phụ trách ({teacherProfileTarget.classrooms.length})
                </h4>

                {teacherProfileTarget.classrooms.length > 0 ? (
                  <div className="space-y-2">
                    {teacherProfileTarget.classrooms.map((c) => (
                      <div
                        key={c.id}
                        onClick={() => {
                          const target = teacherProfileTarget;
                          setTeacherProfileTarget(null);
                          setDetailTarget({ teacher: target, cls: c });
                        }}
                        className="flex items-center justify-between rounded-xl border border-slate-200 p-3 hover:border-violet-300 hover:bg-violet-50/40 cursor-pointer transition-all"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] font-bold text-violet-700 bg-violet-100 px-2 py-0.5 rounded-md">
                              {c.subject}
                            </span>
                            <h5 className="font-bold text-slate-800 text-xs">{c.name}</h5>
                          </div>
                          <span className="text-[11px] text-slate-400 mt-0.5 block">
                            Sĩ số: {c.studentCount} học sinh
                          </span>
                        </div>

                        <span className="text-xs font-semibold text-violet-600">Xem chi tiết →</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 italic">Thầy/Cô hiện tại chưa mở lớp mới.</p>
                )}
              </div>
            </div>

            <div className="flex justify-end border-t border-slate-100 bg-slate-50 p-4 shrink-0">
              <button
                type="button"
                onClick={() => setTeacherProfileTarget(null)}
                className="rounded-xl bg-violet-600 px-4 py-2 text-xs font-bold text-white hover:bg-violet-700 cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Class Detail Modal */}
      {detailTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs"
            onClick={() => setDetailTarget(null)}
          />
          <div className="relative w-full max-w-lg overflow-hidden rounded-3xl bg-white shadow-2xl border border-slate-100 z-10 max-h-[90vh] flex flex-col">
            <div
              className={`bg-gradient-to-r ${getBannerGradientForColor(
                detailTarget.cls.color,
                detailTarget.cls.subject
              )} p-6 text-white shrink-0`}
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <span className="rounded-lg bg-white/20 backdrop-blur-xs px-2.5 py-0.5 text-xs font-bold text-white border border-white/20">
                      {detailTarget.cls.subject}
                    </span>
                    {detailTarget.cls.label && (
                      <span className="rounded-lg bg-amber-400/20 backdrop-blur-xs px-2 py-0.5 text-xs font-semibold text-amber-100 border border-amber-300/30">
                        Lớp {detailTarget.cls.label}
                      </span>
                    )}
                    {detailTarget.cls.membershipStatus === "joined" && (
                      <span className="flex items-center gap-1 rounded-lg bg-emerald-500/25 px-2.5 py-0.5 text-xs font-bold text-emerald-100 border border-emerald-300/30">
                        <Icon name="check" size={13} />
                        Đã là thành viên
                      </span>
                    )}
                  </div>
                  <h2 className="text-xl sm:text-2xl font-bold leading-tight text-white mb-1">
                    {detailTarget.cls.name}
                  </h2>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-white/85">
                    <span className="font-semibold text-white">
                      Giáo viên: {detailTarget.teacher.displayName}
                    </span>
                    <span>•</span>
                    <span>{detailTarget.cls.studentCount} học sinh</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setDetailTarget(null)}
                  className="rounded-xl p-1.5 text-white/80 hover:bg-white/20 hover:text-white transition-colors cursor-pointer"
                  aria-label="Đóng"
                >
                  <Icon name="close" size={18} />
                </button>
              </div>
            </div>

            <div className="p-6 space-y-5 overflow-y-auto">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                  Mô tả lớp học
                </div>
                <p className="text-sm text-slate-600 leading-relaxed bg-slate-50 rounded-2xl p-4 border border-slate-100">
                  {detailTarget.cls.description?.trim() ||
                    "Lớp bồi dưỡng kiến thức và rèn luyện kỹ năng cùng giáo viên Smart Lotus."}
                </p>
              </div>

              <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-4 text-xs text-slate-600 space-y-1.5">
                <div className="font-bold text-slate-800">Thông tin giáo viên</div>
                <div>Thầy/Cô: {detailTarget.teacher.displayName}</div>
                <div>Email: {detailTarget.teacher.email}</div>
                {detailTarget.teacher.school && <div>Trường: {detailTarget.teacher.school}</div>}
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setDetailTarget(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Đóng
                </button>
                {detailTarget.cls.membershipStatus === "joined" ? (
                  <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-100 px-4 py-2 text-xs font-bold text-emerald-700">
                    <Icon name="check" size={14} />
                    Đã tham gia lớp
                  </span>
                ) : detailTarget.cls.requestStatus === "pending" ? (
                  <span className="inline-flex items-center gap-1.5 rounded-xl bg-amber-100 px-4 py-2 text-xs font-bold text-amber-800">
                    <Icon name="hourglass" size={14} />
                    Đã gửi yêu cầu · Chờ duyệt
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={requestingClassId === detailTarget.cls.id}
                    onClick={() =>
                      void handleRequestJoin(
                        detailTarget.teacher.displayName,
                        detailTarget.cls.id,
                        detailTarget.cls.name
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:from-violet-700 hover:to-indigo-700 cursor-pointer disabled:opacity-60"
                  >
                    <Icon name="plus" size={14} />
                    <span>
                      {requestingClassId === detailTarget.cls.id
                        ? "Đang gửi..."
                        : detailTarget.cls.requestStatus === "declined"
                          ? "Gửi lại yêu cầu xin vào"
                          : "Xin vào lớp"}
                    </span>
                  </button>
                )}
              </div>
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
              <h3 className="text-lg font-bold">Nhập mã mời lớp học</h3>
              <p className="mt-1 text-xs text-violet-100">
                Nhập mã do Thầy/Cô cung cấp để tham gia lớp ngay lập tức!
              </p>
            </div>

            <form onSubmit={(e) => void handleJoinByCode(e)} className="p-6 space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Mã lớp học</label>
                <input
                  type="text"
                  autoFocus
                  value={inviteCode}
                  onChange={(e) => {
                    setInviteCode(e.target.value.toUpperCase());
                    setCodeError("");
                  }}
                  maxLength={12}
                  placeholder="VD: A1B2C3D4E5"
                  className="w-full rounded-2xl border border-slate-300 py-3 px-4 text-center text-lg font-extrabold uppercase tracking-widest text-violet-700 placeholder-slate-300 focus:border-violet-600 focus:outline-none focus:ring-4 focus:ring-violet-500/10"
                />
                {codeError && <p className="text-xs text-rose-500 font-medium">{codeError}</p>}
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
                  disabled={joiningByCode}
                  className="flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-violet-600 py-2.5 text-xs font-bold text-white shadow-md shadow-violet-200 hover:bg-violet-700 transition-all active:scale-95 cursor-pointer disabled:opacity-60"
                >
                  <span>{joiningByCode ? "Đang tham gia..." : "Vào lớp ngay"}</span>
                  <Icon name="arrow" size={15} />
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* How It Works Modal */}
      {isHowItWorksOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs"
            onClick={() => setIsHowItWorksOpen(false)}
          />
          <div className="relative w-full max-w-lg overflow-hidden rounded-3xl bg-white shadow-2xl border border-slate-100 z-10 text-slate-700">
            <div className="bg-gradient-to-r from-violet-600 to-indigo-700 p-6 text-white text-center relative">
              <button
                type="button"
                onClick={() => setIsHowItWorksOpen(false)}
                className="absolute top-4 right-4 rounded-xl p-1 text-white/80 hover:bg-white/20 transition-colors cursor-pointer"
                aria-label="Đóng"
              >
                <Icon name="close" size={18} />
              </button>

              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white/20 backdrop-blur-md mb-2">
                <Icon name="sparkles" size={24} className="text-amber-300" />
              </div>
              <h3 className="text-xl font-bold">Quy trình tham gia lớp học thêm</h3>
              <p className="mt-1 text-xs text-violet-100">
                Dễ dàng kết nối cùng thầy cô giáo và bắt đầu học tập chỉ qua 4 bước đơn giản!
              </p>
            </div>

            <div className="p-6 space-y-4">
              <div className="space-y-3">
                {[
                  {
                    step: "1",
                    icon: "search" as const,
                    title: "Tìm kiếm lớp & Thầy cô giáo",
                    desc: "Tìm theo tên thầy cô dạy tại trường hoặc theo môn học Toán, Tiếng Việt, Tiếng Anh, STEM.",
                  },
                  {
                    step: "2",
                    icon: "plus" as const,
                    title: "Gửi yêu cầu xin vào lớp",
                    desc: 'Nhấn nút "Xin vào lớp" trên thẻ lớp học thêm để gửi yêu cầu xét duyệt tới thầy cô.',
                  },
                  {
                    step: "3",
                    icon: "check" as const,
                    title: "Nhận thông báo được duyệt",
                    desc: 'Sau khi thầy cô xác nhận, trạng thái lớp chuyển thành "Đã tham gia lớp".',
                  },
                  {
                    step: "4",
                    icon: "book" as const,
                    title: "Nhận bài tập & Học tập",
                    desc: "Toàn bộ bài tập của lớp sẽ xuất hiện trong mục Lớp học để bạn bắt đầu rèn luyện.",
                  },
                ].map((st) => (
                  <div
                    key={st.step}
                    className="flex items-start gap-3.5 rounded-2xl bg-slate-50 p-3.5 border border-slate-100"
                  >
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-600 text-white font-bold shrink-0 shadow-xs">
                      <Icon name={st.icon} size={18} />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-slate-800">
                        Bước {st.step}: {st.title}
                      </h4>
                      <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{st.desc}</p>
                    </div>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setIsHowItWorksOpen(false)}
                className="w-full rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 py-3 text-xs font-bold text-white shadow-xs hover:from-violet-700 hover:to-indigo-700 transition-all cursor-pointer"
              >
                Đã hiểu, bắt đầu khám phá
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
