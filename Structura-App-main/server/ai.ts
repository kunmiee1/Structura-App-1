import { GoogleGenAI, Type } from '@google/genai';

const GEMINI_MODEL = 'gemini-4-hydrogen';

function getGenAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Set GEMINI_API_KEY in the server environment to enable AI task execution.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export type AiTaskActionType =
  | 'execute'
  | 'subtasks'
  | 'client_update'
  | 'sop_draft'
  | 'custom';

export interface PerformTaskInput {
  workspaceName: string;
  workspaceIndustry: string;
  userFullName: string;
  userRole: string;
  taskTitle: string;
  taskDescription: string;
  priority: string;
  dueDate: string;
  clientName?: string;
  projectName?: string;
  actionType: AiTaskActionType;
  customInstruction?: string;
}

export interface PerformTaskResult {
  headline: string;
  summary: string;
  deliverableTitle: string;
  deliverableContent: string;
  actionSteps: {
    step: string;
    ownerHint: string;
    eta: string;
  }[];
  recommendedNextStatus: 'in_progress' | 'review' | 'completed';
}

export async function performWorkspaceTask(
  input: PerformTaskInput
): Promise<PerformTaskResult> {
  const ai = getGenAIClient();

  const modeDirectives: Record<AiTaskActionType, string> = {
    execute:
      'Complete the substantive draft deliverable for this task immediately (executive brief, structured analysis, ready-to-use document, or completed checklist) so the team member can review and ship it right away.',
    subtasks:
      'Break this task down into a crisp, high-clarity execution sequence with exact milestones, owner roles, acceptance criteria, and a concise execution brief.',
    client_update:
      'Draft a polished, warm, executive client-ready update email/message covering progress, key next steps, approvals needed, and timeline confidence.',
    sop_draft:
      'Convert this task into a clean, repeatable Standard Operating Procedure (SOP) in Markdown with Objective, Preconditions, Numbered Steps, Quality Check, and Escalation Path.',
    custom:
      'Follow the user custom instruction precisely while staying grounded in the task context and workspace profile.',
  };

  const prompt = [
    `You are StructuraHQ Operations AI working inside the company workspace "${input.workspaceName}" (${input.workspaceIndustry}).`,
    `Active team member: ${input.userFullName} (${input.userRole}).`,
    `Task Title: ${input.taskTitle}`,
    `Task Description: ${input.taskDescription || 'No detailed description provided yet.'}`,
    `Priority: ${input.priority} | Due Date: ${input.dueDate}`,
    input.clientName ? `Client Account: ${input.clientName}` : 'Scope: Internal Company Operations',
    input.projectName ? `Project: ${input.projectName}` : '',
    `Requested Action Mode: ${input.actionType}`,
    `Directive: ${modeDirectives[input.actionType]}`,
    input.customInstruction
      ? `Additional User Instruction: ${input.customInstruction}`
      : '',
    `Produce practical, concrete, business-ready output tailored to a modern professional services & operations team anywhere in the world (use the workspace's currency, or neutral wording, when referencing money). Avoid filler phrases.`,
  ]
    .filter(Boolean)
    .join('\n');

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          headline: {
            type: Type.STRING,
            description: 'Short 6-10 word executive headline describing what was produced.',
          },
          summary: {
            type: Type.STRING,
            description: '1-2 sentence executive summary of the completed AI work.',
          },
          deliverableTitle: {
            type: Type.STRING,
            description: 'Title of the drafted deliverable or SOP.',
          },
          deliverableContent: {
            type: Type.STRING,
            description:
              'Complete, ready-to-use deliverable body in clean readable Markdown/plain text with clear headings and bullet points.',
          },
          actionSteps: {
            type: Type.ARRAY,
            description: '3 to 5 concrete next execution steps.',
            items: {
              type: Type.OBJECT,
              properties: {
                step: { type: Type.STRING },
                ownerHint: { type: Type.STRING },
                eta: { type: Type.STRING },
              },
              required: ['step', 'ownerHint', 'eta'],
            },
          },
          recommendedNextStatus: {
            type: Type.STRING,
            enum: ['in_progress', 'review', 'completed'],
          },
        },
        required: [
          'headline',
          'summary',
          'deliverableTitle',
          'deliverableContent',
          'actionSteps',
          'recommendedNextStatus',
        ],
      },
    },
  });

  const rawText = response.text;
  if (!rawText) {
    throw new Error('AI returned an empty response. Please try again.');
  }

  return JSON.parse(rawText) as PerformTaskResult;
}

export interface PrioritizeDayInput {
  workspaceName: string;
  userFullName: string;
  tasks: {
    id: string;
    title: string;
    priority: string;
    status: string;
    dueDate: string;
    clientName?: string;
  }[];
  projects: {
    name: string;
    priority: string;
    progress: number;
    deadline: string;
  }[];
}

export interface PrioritizeDayResult {
  headline: string;
  executiveBrief: string;
  topPriorityTaskId: string;
  priorityOrder: {
    taskId: string;
    title: string;
    whyNow: string;
    recommendedAction: string;
  }[];
  quickWins: string[];
}

export async function prioritizeWorkspaceDay(
  input: PrioritizeDayInput
): Promise<PrioritizeDayResult> {
  const ai = getGenAIClient();

  const prompt = [
    `You are StructuraHQ Executive Priority Advisor for "${input.workspaceName}".`,
    `User: ${input.userFullName}. Today's date: ${new Date().toISOString().slice(0, 10)}.`,
    `Open Tasks JSON: ${JSON.stringify(input.tasks.slice(0, 15))}`,
    `Active Projects JSON: ${JSON.stringify(input.projects.slice(0, 8))}`,
    `Rank the top 3-4 highest-priority tasks to execute FIRST today based on urgency, deadline proximity, and client impact. Be crisp, decisive, and practical.`,
  ].join('\n');

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          headline: { type: Type.STRING },
          executiveBrief: { type: Type.STRING },
          topPriorityTaskId: { type: Type.STRING },
          priorityOrder: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                taskId: { type: Type.STRING },
                title: { type: Type.STRING },
                whyNow: { type: Type.STRING },
                recommendedAction: { type: Type.STRING },
              },
              required: ['taskId', 'title', 'whyNow', 'recommendedAction'],
            },
          },
          quickWins: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: [
          'headline',
          'executiveBrief',
          'topPriorityTaskId',
          'priorityOrder',
          'quickWins',
        ],
      },
    },
  });

  const rawText = response.text;
  if (!rawText) {
    throw new Error('AI priority advisor returned an empty response.');
  }

  return JSON.parse(rawText) as PrioritizeDayResult;
}
