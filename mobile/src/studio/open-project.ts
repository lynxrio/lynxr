import type { Adaptation } from "../contracts";
import { canRecordScript } from "../../../shared/product";
import { newProject, type Project } from "./model";

export async function openRecordingProject({
  owner,
  job,
  title,
  api,
  isCurrent,
  id,
  now,
  context,
}: {
  context?:Project["creatorContext"];
  owner: string;
  job: Adaptation;
  title: string;
  isCurrent: () => boolean;
  id: () => string;
  now: string;
  api: {
    list: () => Promise<(Project & { damaged?: boolean })[]>;
    save: (project: Project, create: boolean) => Promise<Project>;
  };
}) {
  const check = () => {
    if (!isCurrent())
      throw Error("Your account changed. Reopen the script before recording.");
  };
  check();
  if (!canRecordScript(job)) throw Error("This script is not ready to record.");
  const recordingJob =
    job.recordingVersion === "original"
      ? { ...job, id: "original:" + job.id }
      : job;
  const projects = await api.list();
  check();
  const existing = projects.find(
    (p) => !p.damaged && p.ownerId === owner && p.script.id === recordingJob.id,
  );
  // Words they changed since, on the website or in the script, are what they should read. Once anything is filmed it stays as it was.
  const edited = (job as { editedAt?: string }).editedAt;
  if (existing && edited && edited > existing.updatedAt && !existing.takes.length && !existing.recording) {
    const next = newProject(owner, recordingJob, title, id, now);
    const saved = await api.save({ ...existing, script: next.script, shots: next.shots, roll: undefined }, false);
    check();
    return saved;
  }
  const project =
    existing ??
    (await api.save({...newProject(owner, recordingJob, title, id, now),...(context?{creatorContext:context}:{})}, true));
  check();
  return project;
}
