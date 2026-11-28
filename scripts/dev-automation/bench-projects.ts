import { mkdir } from "node:fs/promises";
import { DEFAULT_PROJECT_ACCESS_LEVEL, PROJECT_LIMITS, type ProjectSummary } from "@codebot/contracts/ipc";
import { AgentThreadStore } from "../../src/backend/agent-threads/agent-thread-store";
import { CodeBotDatabase } from "../../src/backend/codebot-database";
import { runCauseEffect } from "../../src/backend/effect-boundary";
import { ProjectStore } from "../../src/backend/projects/project-store";

const PROJECT_NAME = "Bench project";

export interface BenchProjectPlacement {
  projects: number;
  chats: number;
}

export async function placeAgentsInProjects(profile: string, mainFolder: string): Promise<BenchProjectPlacement> {
  await mkdir(mainFolder, { recursive: true });
  const database = new CodeBotDatabase(profile);
  try {
    await runCauseEffect(database.initialize());
    const projects = new ProjectStore({ database });
    const threads = new AgentThreadStore(database);
    const agents = database.listAgents();
    const started = Date.now();
    const placed = agents.map((agent, index) => ({
      ...agent,
      projectId: `bench-project-${Math.floor(index / PROJECT_LIMITS.agents) + 1}`,
    }));
    for (let start = 0; start < placed.length; start += PROJECT_LIMITS.agents) {
      const group = placed.slice(start, start + PROJECT_LIMITS.agents);
      const number = start / PROJECT_LIMITS.agents + 1;
      const createdAt = new Date(started + number).toISOString();
      const project: ProjectSummary = {
        id: `bench-project-${number}`,
        name: `${PROJECT_NAME} ${number}`,
        color: null,
        mainFolder,
        additionalFolders: [],
        accessLevel: DEFAULT_PROJECT_ACCESS_LEVEL,
        defaultRuntime: null,
        replyRule: null,
        instructions: "",
        agentIds: group.map((agent) => agent.id),
        ownerId: null,
        createdAt,
        updatedAt: createdAt,
        archivedAt: null,
      };
      projects.create(project);
    }
    database.replaceAgents(`agents:bench-projects:${started}`, placed, "agents.bench-projects");
    let chats = 0;
    for (const agent of placed) {
      const conversation = database.readConversation(agent.id, agent.threadId ?? null);
      if (conversation.messages.length === 0) continue;
      const chat = threads.create({ agentId: agent.id, origin: "user", title: agent.name, titleSource: "auto" });
      database.persistConversation(
        {
          agentId: agent.id,
          threadId: chat.threadId,
          activeTurnId: null,
          revision: 0,
          messages: conversation.messages,
        },
        "dev-seed.created",
        { seedVersion: 1, benchProject: true },
        `dev-seed:bench-chat:${agent.id}`,
      );
      chats += 1;
    }
    return { projects: Math.ceil(placed.length / PROJECT_LIMITS.agents), chats };
  } finally {
    database.close();
  }
}
