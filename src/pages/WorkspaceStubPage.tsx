import { FormEvent, ReactNode, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Activity, ArrowLeft, BriefcaseBusiness, CirclePlus, ListTodo, Users } from 'lucide-react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { BrandMark } from '../components/BrandMark';
import { useAuth } from '../contexts/AuthContext';
import { generateDocumentId } from '../lib/crypto';
import { normalizeEmail, sanitizeDisplayText } from '../lib/domain';
import { db, extractFirestoreErrorMessage } from '../lib/firebase';

interface DivisionInfo {
  name: string;
  slugPath: string;
  parentDivisionId: string | null;
  shortDescription: string;
  description: string;
  focusAreas: string[];
  isActive: boolean;
  isPublished: boolean;
  ancestorIds: string[];
}

interface WorkspaceMembership {
  id: string;
  userId: string;
  displayName?: string;
  email?: string;
  role: 'division_admin' | 'project_manager' | 'employee';
  isActive: boolean;
}

interface ProjectRow {
  id: string;
  title: string;
  description: string;
  divisionId: string;
  managerId: string;
  teamIds: string[];
  priority: 'low' | 'medium' | 'high' | 'critical';
  visibility: 'org' | 'division' | 'restricted';
  progress: number;
  createdAt?: { toDate: () => Date };
}

interface TaskRow {
  id: string;
  projectId: string;
  divisionId: string;
  title: string;
  description: string;
  assigneeIds: string[];
  priority: 'low' | 'medium' | 'high' | 'critical';
  status: 'todo' | 'in_progress' | 'under_review' | 'completed' | 'on_hold';
  deadline?: string;
}

const priorities = ['low', 'medium', 'high', 'critical'] as const;

export function WorkspaceStubPage() {
  const { divisionId = '' } = useParams();
  const { profile, firebaseUser, memberships, logout } = useAuth();
  const [division, setDivision] = useState<DivisionInfo | null>(null);
  const [team, setTeam] = useState<WorkspaceMembership[]>([]);
  const [projectSources, setProjectSources] = useState<Record<string, ProjectRow[]>>({});
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [loadError, setLoadError] = useState('');
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [projectTitle, setProjectTitle] = useState('');
  const [projectDescription, setProjectDescription] = useState('');
  const [projectManagerId, setProjectManagerId] = useState('');
  const [projectTeamIds, setProjectTeamIds] = useState<string[]>([]);
  const [projectPriority, setProjectPriority] = useState<ProjectRow['priority']>('medium');
  const [projectVisibility, setProjectVisibility] = useState<ProjectRow['visibility']>('division');
  const [savingProject, setSavingProject] = useState(false);
  const [taskProjectId, setTaskProjectId] = useState('');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDescription, setTaskDescription] = useState('');
  const [taskAssigneeId, setTaskAssigneeId] = useState('');
  const [taskPriority, setTaskPriority] = useState<TaskRow['priority']>('medium');
  const [taskDeadline, setTaskDeadline] = useState('');
  const [savingTask, setSavingTask] = useState(false);

  const currentMembership = memberships.find((item) => item.divisionId === divisionId && item.isActive);
  const canManageDivision = profile?.systemRole === 'super_admin' || currentMembership?.role === 'division_admin';
  const projects = useMemo(() => {
    const rows = Object.values(projectSources).flat();
    return [...new Map(rows.map((project) => [project.id, project])).values()].sort((a, b) => a.title.localeCompare(b.title));
  }, [projectSources]);
  const canManageTasks = canManageDivision
    || currentMembership?.role === 'project_manager'
    || projects.some((project) => project.managerId === firebaseUser?.uid);
  const activeTeam = useMemo(() => team.filter((member) => member.isActive), [team]);
  const adminCount = activeTeam.filter((member) => member.role === 'division_admin').length;
  const managers = activeTeam;

  useEffect(() => {
    document.title = `${division?.name || 'Division'} Workspace · ProTechT`;
  }, [division?.name]);

  useEffect(() => {
    if (!divisionId) return;
    const unsubDivision = onSnapshot(doc(db, 'divisions', divisionId), (snapshot) => {
      setDivision(snapshot.exists() ? snapshot.data() as DivisionInfo : null);
    }, (error) => setLoadError(`Division details: ${error.message}`));
    const unsubTeam = onSnapshot(
      query(collection(db, 'memberships'), where('divisionId', '==', divisionId)),
      (snapshot) => setTeam(snapshot.docs.map((item) => ({
        id: item.id,
        ...(item.data() as Omit<WorkspaceMembership, 'id'>),
      }))),
      (error) => setLoadError(
        `Team membership: ${error.message}. Confirm the active division membership and deploy the current Firestore rules.`,
      ),
    );
    return () => { unsubDivision(); unsubTeam(); };
  }, [divisionId]);

  useEffect(() => {
    if (!divisionId || !firebaseUser) return;
    const isAdmin = profile?.systemRole === 'super_admin' || memberships.some((item) => item.divisionId === divisionId && item.isActive && item.role === 'division_admin');
    const unsubscribers: Array<() => void> = [];
    const attach = (source: string, q: ReturnType<typeof query>) => {
      unsubscribers.push(onSnapshot(q, (snapshot) => {
        setProjectSources((current) => ({ ...current, [source]: snapshot.docs.map((item) => ({ id: item.id, ...(item.data() as Omit<ProjectRow, 'id'>) })) }));
      }, (error) => setLoadError(`Projects: ${error.message}`)));
    };
    if (isAdmin) {
      attach('division', query(collection(db, 'projects'), where('divisionId', '==', divisionId)));
    } else {
      attach('manager', query(collection(db, 'projects'), where('divisionId', '==', divisionId), where('managerId', '==', firebaseUser.uid)));
      attach('team', query(collection(db, 'projects'), where('divisionId', '==', divisionId), where('teamIds', 'array-contains', firebaseUser.uid)));
      attach('divisionVisible', query(collection(db, 'projects'), where('divisionId', '==', divisionId), where('visibility', '==', 'division')));
    }
    return () => { unsubscribers.forEach((unsubscribe) => unsubscribe()); };
  }, [divisionId, firebaseUser, profile?.systemRole, memberships]);

  useEffect(() => {
    if (!firebaseUser || !divisionId) return;
    setTasks([]);
    const isAdmin = profile?.systemRole === 'super_admin' || memberships.some((item) => item.divisionId === divisionId && item.isActive && item.role === 'division_admin');
    const isProjectManager = memberships.some((item) => item.divisionId === divisionId && item.isActive && item.role === 'project_manager');
    if (isAdmin || isProjectManager) {
      const unsubscribe = onSnapshot(query(collection(db, 'tasks'), where('divisionId', '==', divisionId)), (snapshot) => {
        setTasks(snapshot.docs.map((item) => ({ id: item.id, ...(item.data() as Omit<TaskRow, 'id'>) })));
      }, (error) => setLoadError(`Tasks: ${error.message}`));
      return unsubscribe;
    }
    const unsubscribers: Array<() => void> = [];
    const addTasks = (key: string, taskQuery: ReturnType<typeof query>) => {
      unsubscribers.push(onSnapshot(taskQuery, (snapshot) => {
        setTasks((current) => {
          const nextRows = snapshot.docs.map((item) => ({ id: item.id, ...(item.data() as Omit<TaskRow, 'id'>) }));
          const retained = current.filter((task) => !task.divisionId || task.divisionId === divisionId);
          return [...new Map([...retained, ...nextRows].map((task) => [task.id, task])).values()];
        });
      }, (error) => setLoadError(`${key}: ${error.message}`)));
    };
    addTasks('Assigned tasks', query(collection(db, 'tasks'), where('divisionId', '==', divisionId), where('assigneeIds', 'array-contains', firebaseUser.uid)));
    projects.filter((project) => project.managerId === firebaseUser.uid).forEach((project) => {
      addTasks(`Tasks for ${project.title}`, query(collection(db, 'tasks'), where('projectId', '==', project.id)));
    });
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, [divisionId, firebaseUser, profile?.systemRole, memberships, projects]);

  useEffect(() => {
    if (!managers.length) return;
    const valid = managers.some((member) => member.userId === projectManagerId);
    if (!valid) setProjectManagerId(managers.find((member) => member.userId === firebaseUser?.uid)?.userId || managers[0].userId);
  }, [managers, projectManagerId, firebaseUser?.uid]);

  const handleCreateProject = async (event: FormEvent) => {
    event.preventDefault();
    if (!firebaseUser || !division || !canManageDivision) return;
    const title = sanitizeDisplayText(projectTitle, 160);
    if (!title || !projectManagerId) {
      setFeedback({ kind: 'error', text: 'Enter a project title and choose an assigned project manager.' });
      return;
    }
    if (projectTeamIds.length > 50) {
      setFeedback({ kind: 'error', text: 'A project can have at most 50 team members.' });
      return;
    }
    setSavingProject(true);
    setFeedback(null);
    try {
      const projectId = generateDocumentId('prj');
      const batch = writeBatch(db);
      batch.set(doc(db, 'projects', projectId), {
        title,
        description: sanitizeDisplayText(projectDescription, 4000),
        divisionId,
        ancestorIds: division.ancestorIds || [],
        managerId: projectManagerId,
        teamIds: [...new Set(projectTeamIds)],
        priority: projectPriority,
        visibility: projectVisibility,
        progress: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'auditLogs', generateDocumentId('log')), {
        category: 'project', action: 'PROJECT_CREATED', actorUid: firebaseUser.uid,
        actorEmail: normalizeEmail(firebaseUser.email || ''), targetType: 'project', targetId: projectId,
        summary: `Created project ${title} in ${division.name}.`, createdAt: serverTimestamp(),
      });
      await batch.commit();
      setProjectTitle(''); setProjectDescription(''); setProjectTeamIds([]); setProjectPriority('medium');
      setFeedback({ kind: 'success', text: `${title} was created and assigned.` });
    } catch (error) {
      setFeedback({ kind: 'error', text: extractFirestoreErrorMessage(error) });
    } finally { setSavingProject(false); }
  };

  const handleCreateTask = async (event: FormEvent) => {
    event.preventDefault();
    if (!firebaseUser || !division || !canManageTasks) return;
    const project = projects.find((item) => item.id === taskProjectId);
    const isProjectManager = project?.managerId === firebaseUser.uid;
    const cleanTaskTitle = sanitizeDisplayText(taskTitle, 180);
    if (!cleanTaskTitle) {
      setFeedback({ kind: 'error', text: 'Enter a task title.' });
      return;
    }
    if (!project || (!canManageDivision && !isProjectManager)) {
      setFeedback({ kind: 'error', text: 'Choose a project you manage.' });
      return;
    }
    if (!taskAssigneeId || !(project.teamIds.includes(taskAssigneeId) || project.managerId === taskAssigneeId)) {
      setFeedback({ kind: 'error', text: 'Choose an assignee on this project team.' });
      return;
    }
    setSavingTask(true); setFeedback(null);
    try {
      const taskId = generateDocumentId('task');
      const batch = writeBatch(db);
      batch.set(doc(db, 'tasks', taskId), {
        projectId: project.id, divisionId, ancestorIds: division.ancestorIds || [],
        title: cleanTaskTitle, description: sanitizeDisplayText(taskDescription, 4000),
        assigneeIds: [taskAssigneeId], priority: taskPriority, status: 'todo',
        ...(taskDeadline ? { deadline: taskDeadline } : {}),
        createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'auditLogs', generateDocumentId('log')), {
        category: 'task', action: 'TASK_ASSIGNED', actorUid: firebaseUser.uid,
        actorEmail: normalizeEmail(firebaseUser.email || ''), targetType: 'task', targetId: taskId,
        summary: `Assigned task ${taskTitle} on ${project.title}.`, createdAt: serverTimestamp(),
      });
      await batch.commit();
      setTaskTitle(''); setTaskDescription(''); setTaskDeadline('');
      setFeedback({ kind: 'success', text: 'Task created and assigned.' });
    } catch (error) {
      setFeedback({ kind: 'error', text: extractFirestoreErrorMessage(error) });
    } finally { setSavingTask(false); }
  };

  const handleTaskStatus = async (task: TaskRow, status: TaskRow['status']) => {
    if (!firebaseUser) return;
    try {
      await updateDoc(doc(db, 'tasks', task.id), { status, updatedAt: serverTimestamp() });
      setFeedback({ kind: 'success', text: `Task marked ${status.replace('_', ' ')}.` });
    } catch (error) {
      setFeedback({ kind: 'error', text: extractFirestoreErrorMessage(error) });
    }
  };

  const handleProgress = async (project: ProjectRow, progress: number) => {
    try {
      await updateDoc(doc(db, 'projects', project.id), { progress, updatedAt: serverTimestamp() });
    } catch (error) {
      setFeedback({ kind: 'error', text: extractFirestoreErrorMessage(error) });
    }
  };

  const handleProjectAssignments = async (project: ProjectRow, managerId: string, teamIds: string[]) => {
    if (teamIds.length > 50) {
      setFeedback({ kind: 'error', text: 'A project can have at most 50 team members.' });
      return;
    }
    try {
      await updateDoc(doc(db, 'projects', project.id), {
        managerId: canManageDivision ? managerId : project.managerId,
        teamIds: [...new Set(teamIds)],
        updatedAt: serverTimestamp(),
      });
      setFeedback({ kind: 'success', text: `Team assignments updated for ${project.title}.` });
    } catch (error) {
      setFeedback({ kind: 'error', text: extractFirestoreErrorMessage(error) });
    }
  };

  const toggleTeamMember = (userId: string) => setProjectTeamIds((current) => current.includes(userId) ? current.filter((id) => id !== userId) : [...current, userId]);
  const memberLabel = (userId: string) => activeTeam.find((member) => member.userId === userId)?.displayName || activeTeam.find((member) => member.userId === userId)?.email || userId;
  const activeTasks = tasks.filter((task) => task.status !== 'completed');

  return (
    <div className="min-h-screen bg-[#111614] text-[#E7EAE5]">
      <header className="h-16 px-6 border-b border-[#2E3834] bg-[#111614]"><div className="max-w-6xl mx-auto h-full flex items-center justify-between gap-4"><Link to="/" aria-label="ProTechT Home"><BrandMark size="sm" /></Link><div className="flex items-center gap-4"><Link to="/employee/dashboard" className="inline-flex items-center gap-1.5 text-xs text-[#AAB2AD] hover:text-[#E7EAE5]"><ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />My Dashboard</Link><button type="button" onClick={() => void logout()} className="text-xs text-[#AAB2AD] hover:text-[#E7EAE5]">Sign out</button></div></div></header>
      <main className="max-w-6xl mx-auto w-full px-6 py-8 sm:py-10 space-y-7">
        <section className="border border-[#3B5244] bg-gradient-to-br from-[#26372D] via-[#202725] to-[#171D1A] p-6 sm:p-9"><div className="flex flex-wrap items-center gap-2 mb-4"><span className="text-[10px] uppercase tracking-[0.16em] text-[#D0BC80] border border-[#B49A57]/40 px-2 py-1">{currentMembership?.role.replace('_', ' ') || 'Super Admin'} workspace</span><span className="text-[10px] uppercase tracking-[0.16em] text-[#AAB2AD]">/{division?.slugPath || divisionId}</span></div><h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight">{division?.parentDivisionId ? division.name : division ? `ProTechT-${division.name.replace(/^ProTechT-/, '')}` : 'Division workspace'}</h1><p className="text-sm text-[#AAB2AD] mt-2">{division?.shortDescription || 'Manage projects, tasks, and the people assigned to this division.'}</p><div className="flex flex-wrap gap-2 mt-5">{(division?.focusAreas || []).map((area) => <span key={area} className="text-xs border border-[#56615B] bg-[#111614]/60 px-2.5 py-1.5">{area}</span>)}</div></section>
        {loadError && <div role="alert" className="border border-[#693939] bg-[#2E1E1E] px-4 py-3 text-sm text-[#F2CCCC]">{loadError}</div>}
        {feedback && <div role={feedback.kind === 'error' ? 'alert' : 'status'} className={`border px-4 py-3 text-sm ${feedback.kind === 'error' ? 'border-[#693939] bg-[#2E1E1E] text-[#F2CCCC]' : 'border-[#3B5244] bg-[#1C2A21] text-[#D3E5D9]'}`}>{feedback.text}</div>}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3"><Metric icon={<BriefcaseBusiness className="w-4 h-4" />} label="Projects" value={projects.length} /><Metric icon={<ListTodo className="w-4 h-4" />} label="Open tasks" value={activeTasks.length} /><Metric icon={<Users className="w-4 h-4" />} label="Team members" value={activeTeam.length} /><Metric icon={<Activity className="w-4 h-4" />} label="Division admins" value={adminCount} /></section>

        {canManageDivision && <section className="border border-[#2E3834] bg-[#202725] p-5 sm:p-6"><div className="mb-5"><p className="text-xs uppercase tracking-[0.12em] text-[#B49A57]">Project setup</p><h2 className="font-display text-xl font-semibold mt-1">Create and assign a project</h2><p className="text-xs text-[#AAB2AD] mt-1">Choose any active division member as the project / team manager, then assign the team.</p></div>{managers.length ? <form onSubmit={(event) => void handleCreateProject(event)} className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4"><Field label="Project title"><input required maxLength={160} value={projectTitle} onChange={(event) => setProjectTitle(event.target.value)} placeholder="Incident response platform" className={inputClass} /></Field><Field label="Project / team manager"><select required value={projectManagerId} onChange={(event) => setProjectManagerId(event.target.value)} className={inputClass}><option value="">Select manager</option>{managers.map((member) => <option key={member.userId} value={member.userId}>{member.displayName || member.email || member.userId} · {member.role.replace('_', ' ')}</option>)}</select></Field><Field label="Priority"><select value={projectPriority} onChange={(event) => setProjectPriority(event.target.value as ProjectRow['priority'])} className={inputClass}>{priorities.map((priority) => <option key={priority} value={priority}>{priority}</option>)}</select></Field><Field label="Visibility"><select value={projectVisibility} onChange={(event) => setProjectVisibility(event.target.value as ProjectRow['visibility'])} className={inputClass}><option value="division">Division members</option><option value="restricted">Assigned team only</option><option value="org">Organisation</option></select></Field><Field label="Description" className="md:col-span-2"><textarea rows={3} maxLength={4000} value={projectDescription} onChange={(event) => setProjectDescription(event.target.value)} className={`${inputClass} resize-y`} /></Field><div className="md:col-span-2"><p className="text-xs font-medium mb-2">Assign employees</p><div className="flex flex-wrap gap-2">{activeTeam.filter((member) => member.userId !== projectManagerId).map((member) => <label key={member.id} className="inline-flex items-center gap-2 border border-[#2E3834] bg-[#111614] px-3 py-2 text-xs cursor-pointer"><input type="checkbox" checked={projectTeamIds.includes(member.userId)} onChange={() => toggleTeamMember(member.userId)} className="accent-[#B49A57]" />{member.displayName || member.email || member.userId}<span className="text-[#6E7772]">{member.role.replace('_', ' ')}</span></label>)}</div></div><div className="md:col-span-2 xl:col-span-4 flex justify-end"><button type="submit" disabled={savingProject} className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#26372D] border border-[#3B5244] hover:bg-[#31473A] text-sm font-medium disabled:opacity-60"><CirclePlus className="w-4 h-4" />{savingProject ? 'Creating…' : 'Create project'}</button></div></form> : <p className="text-sm text-[#AAB2AD] border border-dashed border-[#3B443F] p-4">Assign at least one division admin or project manager before creating projects.</p>}</section>}

        <section className="space-y-4"><div className="flex items-end justify-between gap-4"><div><p className="text-xs uppercase tracking-[0.12em] text-[#B49A57]">Delivery</p><h2 className="font-display text-2xl font-semibold mt-1">Projects</h2></div><span className="text-xs text-[#AAB2AD]">{projects.length} total</span></div>{projects.length ? <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">{projects.map((project) => <article key={project.id} className="border border-[#2E3834] bg-[#202725] p-5 space-y-4"><div className="flex items-start justify-between gap-4"><div className="min-w-0"><div className="flex flex-wrap gap-2 mb-2"><span className="text-[10px] uppercase tracking-wide border border-[#3B5244] px-2 py-1 text-[#D3E5D9]">{project.priority}</span><span className="text-[10px] uppercase tracking-wide border border-[#56615B] px-2 py-1 text-[#AAB2AD]">{project.visibility}</span></div><h3 className="font-display text-xl font-semibold">{project.title}</h3><p className="text-xs text-[#AAB2AD] mt-1">Team manager: {memberLabel(project.managerId)}</p></div><span className="text-sm font-semibold tabular-nums">{project.progress}%</span></div><p className="text-sm text-[#AAB2AD]">{project.description || 'No project brief provided.'}</p><div><div className="flex justify-between text-[11px] text-[#AAB2AD] mb-1"><span>Progress</span><span>{project.teamIds.length} assigned team members</span></div><select aria-label={`Progress for ${project.title}`} value={project.progress} disabled={!canManageDivision && project.managerId !== firebaseUser?.uid} onChange={(event) => void handleProgress(project, Number(event.target.value))} className="w-full bg-[#111614] border border-[#2E3834] px-2 py-1.5 text-xs"><option value="0">Not started · 0%</option>{[10,20,30,40,50,60,70,80,90,100].map((progress) => <option key={progress} value={progress}>{progress}% complete</option>)}</select></div><div className="flex flex-wrap gap-1.5">{project.teamIds.map((uid) => <span key={uid} className="text-[10px] border border-[#2E3834] px-2 py-1 text-[#AAB2AD]">{memberLabel(uid)}</span>)}</div>{canManageDivision && <ProjectAssignmentEditor project={project} team={activeTeam} canChangeManager onSave={(managerId, teamIds) => handleProjectAssignments(project, managerId, teamIds)} />}{canManageTasks && (canManageDivision || project.managerId === firebaseUser?.uid) && <button type="button" onClick={() => { setTaskProjectId(project.id); setTaskAssigneeId(project.teamIds[0] || project.managerId); document.getElementById('task-creator')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }} className="text-xs text-[#D0BC80] hover:underline">Create a task for this project ↓</button>}</article>)}</div> : <div className="border border-dashed border-[#3B443F] bg-[#202725]/70 p-8 text-center"><BriefcaseBusiness className="w-7 h-7 mx-auto text-[#6E7772] mb-3" /><p className="text-sm text-[#AAB2AD]">No projects are assigned here yet.</p>{canManageDivision && <p className="text-xs text-[#6E7772] mt-1">Use the project setup form above to create the first one.</p>}</div>}</section>

        {canManageTasks && <section id="task-creator" className="border border-[#2E3834] bg-[#202725] p-5 sm:p-6"><div className="mb-5"><p className="text-xs uppercase tracking-[0.12em] text-[#B49A57]">Work assignment</p><h2 className="font-display text-xl font-semibold mt-1">Create and assign a task</h2><p className="text-xs text-[#AAB2AD] mt-1">Tasks can be assigned to a project team member or its manager.</p></div>{projects.filter((project) => canManageDivision || project.managerId === firebaseUser?.uid).length ? <form onSubmit={(event) => void handleCreateTask(event)} className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3"><Field label="Project"><select required value={taskProjectId} onChange={(event) => { setTaskProjectId(event.target.value); const project = projects.find((row) => row.id === event.target.value); setTaskAssigneeId(project?.teamIds[0] || project?.managerId || ''); }} className={inputClass}><option value="">Select project</option>{projects.filter((project) => canManageDivision || project.managerId === firebaseUser?.uid).map((project) => <option key={project.id} value={project.id}>{project.title}</option>)}</select></Field><Field label="Task title"><input required maxLength={180} value={taskTitle} onChange={(event) => setTaskTitle(event.target.value)} className={inputClass} /></Field><Field label="Assign to"><select required value={taskAssigneeId} onChange={(event) => setTaskAssigneeId(event.target.value)} className={inputClass}><option value="">Select team member</option>{(() => { const project = projects.find((item) => item.id === taskProjectId); const ids = [...new Set([...(project?.teamIds || []), ...(project ? [project.managerId] : [])])]; return ids.map((uid) => <option key={uid} value={uid}>{memberLabel(uid)}</option>); })()}</select></Field><Field label="Priority"><select value={taskPriority} onChange={(event) => setTaskPriority(event.target.value as TaskRow['priority'])} className={inputClass}>{priorities.map((priority) => <option key={priority} value={priority}>{priority}</option>)}</select></Field><Field label="Due date"><input type="date" value={taskDeadline} onChange={(event) => setTaskDeadline(event.target.value)} className={inputClass} /></Field><Field label="Description" className="md:col-span-2 xl:col-span-4"><textarea rows={2} maxLength={4000} value={taskDescription} onChange={(event) => setTaskDescription(event.target.value)} className={`${inputClass} resize-y`} /></Field><div className="flex items-end justify-end"><button type="submit" disabled={savingTask} className="w-full px-4 py-2.5 bg-[#26372D] border border-[#3B5244] hover:bg-[#31473A] text-sm font-medium disabled:opacity-60">{savingTask ? 'Assigning…' : 'Assign task'}</button></div></form> : <p className="text-sm text-[#AAB2AD]">Create a project you manage before assigning tasks.</p>}</section>}

        <section className="space-y-4"><div><p className="text-xs uppercase tracking-[0.12em] text-[#B49A57]">Execution</p><h2 className="font-display text-2xl font-semibold mt-1">Tasks</h2></div>{tasks.length ? <div className="border border-[#2E3834] bg-[#202725] divide-y divide-[#2E3834]">{tasks.map((task) => <div key={task.id} className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"><div className="min-w-0"><p className="font-medium">{task.title}</p><p className="text-xs text-[#AAB2AD] mt-1">{projects.find((project) => project.id === task.projectId)?.title || 'Project'} · Assigned to {task.assigneeIds.map(memberLabel).join(', ')}</p>{task.deadline && <p className="text-[11px] text-[#B49A57] mt-1">Due {task.deadline}</p>}</div><div className="flex items-center gap-2 shrink-0"><span className="text-[10px] uppercase border border-[#3B5244] px-2 py-1">{task.status.replace('_', ' ')}</span>{(task.assigneeIds.includes(firebaseUser?.uid || '') || canManageDivision || projects.some((project) => project.id === task.projectId && project.managerId === firebaseUser?.uid)) && <select aria-label={`Status for ${task.title}`} value={task.status} onChange={(event) => void handleTaskStatus(task, event.target.value as TaskRow['status'])} className="text-xs bg-[#111614] border border-[#2E3834] px-2 py-1.5"><option value="todo">To do</option><option value="in_progress">In progress</option><option value="under_review">Under review</option><option value="completed">Completed</option><option value="on_hold">On hold</option></select>}</div></div>)}</div> : <div className="border border-dashed border-[#3B443F] bg-[#202725]/70 p-6 text-sm text-[#AAB2AD]">No tasks are available for this division.</div>}</section>

        <section className="border border-[#2E3834] bg-[#202725] p-5"><div className="flex items-center justify-between gap-4"><div><h2 className="font-display text-lg font-semibold">Team and roles</h2><p className="text-xs text-[#AAB2AD] mt-1">Memberships and project permissions assigned to this division.</p></div><Users className="w-5 h-5 text-[#B49A57]" /></div>{activeTeam.length ? <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">{activeTeam.map((member) => <div key={member.id} className="border border-[#2E3834] bg-[#111614] px-3 py-2.5 flex items-center justify-between gap-2"><div className="min-w-0"><p className="text-xs font-medium truncate">{member.displayName || 'Team member'}</p><p className="text-[10px] text-[#6E7772] truncate">{member.email || member.userId}</p></div><span className="text-[9px] uppercase tracking-wide text-[#D0BC80] shrink-0">{member.role.replace('_', ' ')}</span></div>)}</div> : <p className="text-sm text-[#AAB2AD] mt-4">No active team members yet.</p>}</section>
      </main>
    </div>
  );
}

const inputClass = 'w-full px-3 py-2 bg-[#111614] border border-[#2E3834] text-sm text-[#E7EAE5]';

function Field({ label, className = '', children }: { label: string; className?: string; children: ReactNode }) {
  return <label className={`block text-xs font-medium ${className}`}>{label}<span className="block mt-1.5">{children}</span></label>;
}

function Metric({ icon, label, value }: { icon: ReactNode; label: string; value: number }) {
  return <div className="border border-[#2E3834] bg-[#202725] p-4"><div className="flex items-center justify-between gap-2 text-[#B49A57]"><span className="text-xs text-[#AAB2AD]">{label}</span>{icon}</div><p className="font-display text-2xl font-bold mt-2 tabular-nums">{value}</p></div>;
}

function ProjectAssignmentEditor({ project, team, canChangeManager, onSave }: { project: ProjectRow; team: WorkspaceMembership[]; canChangeManager: boolean; onSave: (managerId: string, teamIds: string[]) => void }) {
  const [managerId, setManagerId] = useState(project.managerId);
  const [teamIds, setTeamIds] = useState(project.teamIds);
  useEffect(() => { setManagerId(project.managerId); setTeamIds(project.teamIds); }, [project.managerId, project.teamIds]);
  const managers = team.filter((member) => member.isActive);
  return <details className="border-t border-[#2E3834] pt-3"><summary className="text-xs text-[#D0BC80] cursor-pointer">Manage project assignments</summary><div className="pt-3 space-y-3"><label className="block text-xs text-[#AAB2AD]">Project / team manager<select disabled={!canChangeManager} value={managerId} onChange={(event) => setManagerId(event.target.value)} className="mt-1 w-full bg-[#111614] border border-[#2E3834] px-2 py-2 text-xs">{managers.map((member) => <option key={member.userId} value={member.userId}>{member.displayName || member.email || member.userId}</option>)}</select></label><div><p className="text-xs text-[#AAB2AD] mb-2">Team members</p><div className="flex flex-wrap gap-2">{team.filter((member) => member.userId !== managerId).map((member) => <label key={member.id} className="inline-flex items-center gap-1.5 text-[11px] border border-[#2E3834] px-2 py-1.5 cursor-pointer"><input type="checkbox" checked={teamIds.includes(member.userId)} onChange={() => setTeamIds((current) => current.includes(member.userId) ? current.filter((id) => id !== member.userId) : [...current, member.userId])} className="accent-[#B49A57]" />{member.displayName || member.email || member.userId}</label>)}</div></div><button type="button" onClick={() => onSave(managerId, teamIds)} className="px-3 py-2 bg-[#26372D] border border-[#3B5244] text-xs font-medium">Save assignments</button></div></details>;
}
