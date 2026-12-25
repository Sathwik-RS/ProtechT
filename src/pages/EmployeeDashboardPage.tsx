import { FormEvent, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, LogOut } from 'lucide-react';
import { collection, doc, getDoc, onSnapshot, query, serverTimestamp, updateDoc, where, writeBatch } from 'firebase/firestore';
import { BrandMark } from '../components/BrandMark';
import { ProfileIdentityCard } from '../components/ProfileIdentityCard';
import { useAuth } from '../contexts/AuthContext';
import { generateDocumentId } from '../lib/crypto';
import { formatDivisionDisplayName, normalizeEmail, sanitizeDisplayText } from '../lib/domain';
import { db, extractFirestoreErrorMessage } from '../lib/firebase';

interface DashboardProject {
  id: string;
  title: string;
  description: string;
  divisionId: string;
  managerId: string;
  priority: 'low' | 'medium' | 'high' | 'critical';
  progress: number;
}

interface DashboardTask {
  id: string;
  projectId: string;
  divisionId: string;
  title: string;
  description: string;
  status: 'todo' | 'in_progress' | 'under_review' | 'completed' | 'on_hold';
  deadline?: string;
}

export function EmployeeDashboardPage() {
  const { profile, firebaseUser, memberships, logout } = useAuth();
  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [gender, setGender] = useState(profile?.gender || '');
  const [bloodGroup, setBloodGroup] = useState(profile?.bloodGroup || '');
  const [saving, setSaving] = useState(false);
  const [divisionNames, setDivisionNames] = useState<Record<string, string>>({});
  const [projectSources, setProjectSources] = useState<Record<string, DashboardProject[]>>({});
  const [taskSources, setTaskSources] = useState<Record<string, DashboardTask[]>>({});
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null,
  );
  const dashboardRole = profile?.systemRole === 'super_admin'
    ? 'Super Admin'
    : memberships.some((membership) => membership.isActive && membership.role === 'division_admin')
      ? 'Division Admin'
      : memberships.some((membership) => membership.isActive && membership.role === 'project_manager')
        ? 'Project Manager'
        : 'Employee';

  useEffect(() => {
    document.title = 'Employee Dashboard · ProTechT';
  }, []);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName || '');
      setGender(profile.gender || '');
      setBloodGroup(profile.bloodGroup || '');
    }
  }, [profile]);

  useEffect(() => {
    let cancelled = false;
    const active = memberships.filter((membership) => membership.isActive);
    Promise.all(active.map(async (membership) => {
      try {
        const snapshot = await getDoc(doc(db, 'divisions', membership.divisionId));
        if (!snapshot.exists()) return [membership.divisionId, membership.divisionId] as const;
        const division = snapshot.data();
        const label = division.parentDivisionId
          ? String(division.name || membership.divisionId)
          : formatDivisionDisplayName(String(division.name || membership.divisionId), true);
        return [membership.divisionId, label] as const;
      } catch {
        return [membership.divisionId, membership.divisionId] as const;
      }
    })).then((entries) => {
      if (!cancelled) setDivisionNames(Object.fromEntries(entries));
    });
    return () => { cancelled = true; };
  }, [memberships]);

  const projects = Object.values(projectSources).flat().filter((project, index, all) => all.findIndex((item) => item.id === project.id) === index);
  const tasks = Object.values(taskSources).flat().filter((task, index, all) => all.findIndex((item) => item.id === task.id) === index);

  useEffect(() => {
    if (!firebaseUser) { setProjectSources({}); setTaskSources({}); return; }
    const uid = firebaseUser.uid;
    setProjectSources({});
    setTaskSources({});
    const unsubscribers: Array<() => void> = [];
    const addProjects = (key: string, projectQuery: ReturnType<typeof query>) => {
      unsubscribers.push(onSnapshot(projectQuery, (snapshot) => {
        setProjectSources((current) => ({ ...current, [key]: snapshot.docs.map((item) => ({ id: item.id, ...(item.data() as Omit<DashboardProject, 'id'>) })) }));
      }, (error) => console.error('Project listener failed:', error.message)));
    };
    const addTasks = (key: string, taskQuery: ReturnType<typeof query>) => {
      unsubscribers.push(onSnapshot(taskQuery, (snapshot) => {
        setTaskSources((current) => ({ ...current, [key]: snapshot.docs.map((item) => ({ id: item.id, ...(item.data() as Omit<DashboardTask, 'id'>) })) }));
      }, (error) => console.error('Task listener failed:', error.message)));
    };
    addProjects('organisation', query(collection(db, 'projects'), where('visibility', '==', 'org')));
    if (profile?.systemRole === 'super_admin') {
      addProjects('assigned', query(collection(db, 'projects'), where('teamIds', 'array-contains', uid)));
      addProjects('managed', query(collection(db, 'projects'), where('managerId', '==', uid)));
      addTasks('assigned', query(collection(db, 'tasks'), where('assigneeIds', 'array-contains', uid)));
    } else {
      memberships.filter((membership) => membership.isActive).forEach((membership) => {
        const divisionId = membership.divisionId;
        addProjects(`team:${divisionId}`, query(collection(db, 'projects'), where('divisionId', '==', divisionId), where('teamIds', 'array-contains', uid)));
        addProjects(`manager:${divisionId}`, query(collection(db, 'projects'), where('divisionId', '==', divisionId), where('managerId', '==', uid)));
        addProjects(`division:${divisionId}`, query(collection(db, 'projects'), where('divisionId', '==', divisionId), where('visibility', '==', 'division')));
        addTasks(`division:${divisionId}`, query(collection(db, 'tasks'), where('divisionId', '==', divisionId), where('assigneeIds', 'array-contains', uid)));
      });
    }
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, [firebaseUser, memberships, profile?.systemRole]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setFeedback(null);
    const cleanName = sanitizeDisplayText(displayName, 120);
    if (!cleanName) {
      setFeedback({ kind: 'error', text: 'Display name is required.' });
      return;
    }

    setSaving(true);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', firebaseUser.uid), {
        displayName: cleanName,
        gender: gender || null,
        bloodGroup: bloodGroup || null,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'auditLogs', generateDocumentId('log')), {
        category: 'account',
        action: 'PROFILE_UPDATED',
        actorUid: firebaseUser.uid,
        actorEmail: normalizeEmail(firebaseUser.email || ''),
        targetType: 'user',
        targetId: firebaseUser.uid,
        summary: 'Updated own permitted profile fields.',
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      setFeedback({ kind: 'success', text: 'Profile saved.' });
    } catch (err) {
      setFeedback({ kind: 'error', text: extractFirestoreErrorMessage(err) });
    } finally {
      setSaving(false);
    }
  };

  const handleTaskStatus = async (task: DashboardTask, status: DashboardTask['status']) => {
    try {
      await updateDoc(doc(db, 'tasks', task.id), { status, updatedAt: serverTimestamp() });
    } catch (error) {
      setFeedback({ kind: 'error', text: extractFirestoreErrorMessage(error) });
    }
  };

  return (
    <div className="min-h-screen bg-[#111614] text-[#E7EAE5] flex flex-col">
      <header className="h-16 px-6 border-b border-[#2E3834] bg-[#111614]">
        <div className="max-w-5xl mx-auto h-full flex items-center justify-between gap-4">
          <Link to="/" aria-label="ProTechT Home">
            <BrandMark size="sm" />
          </Link>
          <div className="flex items-center gap-4">
            {profile?.systemRole === 'super_admin' && (
              <Link
                to="/admin"
                className="text-xs font-medium text-[#B49A57] hover:underline whitespace-nowrap"
              >
                Admin Console
              </Link>
            )}
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#AAB2AD] hover:text-[#E7EAE5] cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-6 py-10 space-y-8">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.12em] text-[#B49A57] mb-2">
            {dashboardRole} Workspace
          </p>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#E7EAE5]">
            Welcome, {profile?.displayName}
          </h1>
          <p className="text-sm text-[#AAB2AD] mt-1">
            Your assigned projects and tasks, across the divisions you belong to.
          </p>
        </div>

        <section className="space-y-4">
          <div className="flex items-end justify-between gap-3">
            <div><p className="text-xs uppercase tracking-[0.12em] text-[#B49A57]">Your organisation</p><h2 className="font-display text-xl font-semibold mt-1">My divisions</h2></div>
            <span className="text-xs text-[#AAB2AD]">{memberships.filter((item) => item.isActive).length} active assignments</span>
          </div>
          {memberships.filter((item) => item.isActive).length ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {memberships.filter((item) => item.isActive).map((membership) => (
                <Link key={membership.id} to={`/workspace/${membership.divisionId}`} className="group border border-[#2E3834] bg-[#202725] p-5 hover:border-[#B49A57]/60 transition-colors">
                  <div className="flex items-start justify-between gap-3"><div><p className="text-[10px] uppercase tracking-[0.14em] text-[#B49A57]">{membership.role.replace('_', ' ')}</p><h3 className="font-display text-lg font-semibold mt-2 group-hover:text-[#D0BC80]">{divisionNames[membership.divisionId] || 'Division workspace'}</h3><p className="font-mono text-xs text-[#AAB2AD] mt-1">{membership.divisionId}</p></div><span className="text-[#B49A57] text-lg" aria-hidden="true">↗</span></div>
                  <p className="text-xs text-[#AAB2AD] mt-4">Open your division team dashboard</p>
                </Link>
              ))}
            </div>
          ) : <div className="border border-dashed border-[#3B443F] bg-[#202725]/70 px-5 py-6"><p className="text-sm text-[#AAB2AD]">You have not been assigned to a division yet.</p><p className="text-xs text-[#6E7772] mt-1">Your division workspaces will appear here when an administrator assigns your account.</p></div>}
        </section>

        <section className="space-y-4">
          <div className="flex items-end justify-between gap-3"><div><p className="text-xs uppercase tracking-[0.12em] text-[#B49A57]">Delivery</p><h2 className="font-display text-xl font-semibold mt-1">My projects</h2></div><span className="text-xs text-[#AAB2AD]">{projects.length} visible</span></div>
          {projects.length ? <div className="grid grid-cols-1 md:grid-cols-2 gap-4">{projects.map((project) => <Link key={project.id} to={`/workspace/${project.divisionId}`} className="border border-[#2E3834] bg-[#202725] p-5 hover:border-[#B49A57]/60 transition-colors"><div className="flex items-start justify-between gap-3"><div><p className="text-[10px] uppercase tracking-wide text-[#B49A57]">{divisionNames[project.divisionId] || 'Division project'}</p><h3 className="font-display text-lg font-semibold mt-1">{project.title}</h3></div><span className="text-[10px] uppercase border border-[#3B5244] px-2 py-1">{project.priority}</span></div><p className="text-xs text-[#AAB2AD] mt-3 line-clamp-2">{project.description || 'No description provided.'}</p><div className="mt-4"><div className="flex justify-between text-[10px] text-[#AAB2AD] mb-1"><span>Progress</span><span>{project.progress}%</span></div><div className="h-1.5 bg-[#111614]"><div className="h-full bg-[#B49A57]" style={{ width: `${Math.max(0, Math.min(100, project.progress))}%` }} /></div></div><p className="text-[11px] text-[#AAB2AD] mt-3">Open division workspace →</p></Link>)}</div> : <div className="border border-dashed border-[#3B443F] bg-[#202725]/70 p-6 text-sm text-[#AAB2AD]">Projects assigned to you will appear here.</div>}
        </section>

        <section className="space-y-4">
          <div className="flex items-end justify-between gap-3"><div><p className="text-xs uppercase tracking-[0.12em] text-[#B49A57]">Execution</p><h2 className="font-display text-xl font-semibold mt-1">My tasks</h2></div><span className="text-xs text-[#AAB2AD]">{tasks.filter((task) => task.status !== 'completed').length} open</span></div>
          {tasks.length ? <div className="border border-[#2E3834] bg-[#202725] divide-y divide-[#2E3834]">{tasks.map((task) => <div key={task.id} className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"><div><p className="text-sm font-medium">{task.title}</p><p className="text-xs text-[#AAB2AD] mt-1">{projects.find((project) => project.id === task.projectId)?.title || 'Project'}{task.deadline ? ` · Due ${task.deadline}` : ''}</p></div><div className="flex items-center gap-2"><span className="text-[10px] uppercase border border-[#3B5244] px-2 py-1">{task.status.replace('_', ' ')}</span>{task.status !== 'completed' && <select aria-label={`Status for ${task.title}`} value={task.status} onChange={(event) => void handleTaskStatus(task, event.target.value as DashboardTask['status'])} className="text-xs bg-[#111614] border border-[#2E3834] px-2 py-1.5"><option value="todo">To do</option><option value="in_progress">In progress</option><option value="under_review">Under review</option><option value="completed">Completed</option><option value="on_hold">On hold</option></select>}</div></div>)}</div> : <div className="border border-dashed border-[#3B443F] bg-[#202725]/70 p-6 text-sm text-[#AAB2AD]">Tasks assigned to you will appear here.</div>}
        </section>

        <section className="border border-[#2E3834] bg-[#202725] p-6 max-w-xl">
          <h2 className="font-display text-lg font-semibold text-[#E7EAE5] mb-4">My Profile</h2>
          {profile && <div className="mb-5"><ProfileIdentityCard profile={profile} roleLabel={dashboardRole} /></div>}

          {feedback && (
            <div
              role={feedback.kind === 'error' ? 'alert' : 'status'}
              className={`mb-4 p-3 border text-xs flex items-start gap-2 ${
                feedback.kind === 'error'
                  ? 'bg-[#2E1E1E] border-[#693939] text-[#F2CCCC]'
                  : 'bg-[#1C2A21] border-[#3B5244] text-[#D3E5D9]'
              }`}
            >
              {feedback.kind === 'error' ? (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          <form onSubmit={handleSave} className="space-y-4">
            <div>
              <label
                htmlFor="emp-name"
                className="block text-xs font-medium text-[#E7EAE5] mb-1.5"
              >
                Display name
              </label>
              <input
                id="emp-name"
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3 py-2 bg-[#111614] border border-[#2E3834] text-sm text-[#E7EAE5]"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="emp-gender" className="block text-xs font-medium text-[#E7EAE5] mb-1.5">Gender</label>
                <select id="emp-gender" value={gender} onChange={(event) => setGender(event.target.value as typeof gender)} className="w-full px-3 py-2 bg-[#111614] border border-[#2E3834] text-sm text-[#E7EAE5]">
                  <option value="">Select gender</option><option value="female">Female</option><option value="male">Male</option><option value="non_binary">Non-binary</option><option value="other">Other</option><option value="prefer_not_to_say">Prefer not to say</option>
                </select>
              </div>
              <div>
                <label htmlFor="emp-blood-group" className="block text-xs font-medium text-[#E7EAE5] mb-1.5">Blood group</label>
                <select id="emp-blood-group" value={bloodGroup} onChange={(event) => setBloodGroup(event.target.value as typeof bloodGroup)} className="w-full px-3 py-2 bg-[#111614] border border-[#2E3834] text-sm text-[#E7EAE5]">
                  <option value="">Select blood group</option>{['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((group) => <option key={group} value={group}>{group}</option>)}
                </select>
              </div>
            </div>
            <p className="text-xs text-[#AAB2AD]">
              Email: <span className="text-[#E7EAE5]">{profile?.email}</span>
            </p>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 bg-[#26372D] hover:bg-[#31473A] text-sm font-medium border border-[#3B5244] disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
          </form>
        </section>
      </main>
    </div>
  );
}
