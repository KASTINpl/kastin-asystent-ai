import { baseProfile } from "./profile.js";
import { canShare, canEdit } from "./roles.js";
const dayCounts = [12, 19, 14, 24, 17, 28, 21];
const samples = {
  studio: [
    [
      "Pottery workshops",
      "Which classes do you offer?",
      "Hand-building classes, wheel workshops and open studio sessions.",
    ],
    [
      "Saturday booking",
      "Which Saturday class starts at 10:00?",
      "Wheel basics starts at 10:00.",
    ],
  ],
  workshop: [
    [
      "Opening hours",
      "When can I visit?",
      "Tuesday to Saturday, 09:00 to 17:00.",
    ],
    [
      "Repair estimate",
      "Can you estimate a repair?",
      "An operator needs to check the repair.",
    ],
  ],
  garden: [
    [
      "Plant care",
      "Do you run potting classes?",
      "Plant care and potting classes.",
    ],
  ],
};
function record(source, name, owner) {
  return {
    source,
    name,
    owner,
    members: new Map(),
    factor: source === "studio" ? 2 : 1,
    profile: baseProfile(),
    status: "Open",
    threads: samples[source] || [
      [
        "Public question",
        "How does this work?",
        "Answers come from public sources.",
      ],
    ],
    caseTitle:
      source === "studio"
        ? "Move a workshop booking"
        : "Review a visitor request",
  };
}

export function workspace(catalog) {
  const accounts = ["admin", "alex", "sam", "tara"];
  let actor = "admin";
  const records = Object.fromEntries(
    Object.values(catalog).map((p) => [
      p.id,
      record(p.id, p.name, p.id === "workshop" ? "sam" : "alex"),
    ]),
  );
  records.studio?.members.set("tara", "viewer");
  records.studio?.members.set("sam", "editor");
  const access = (r) =>
    actor === "admin"
      ? "admin"
      : r.owner === actor
        ? "owner"
        : r.members.get(actor);
  return {
    switchAccount(id) {
      if (accounts.includes(id)) actor = id;
    },
    list() {
      return {
        account: { id: actor, admin: actor === "admin" },
        projects: Object.entries(records)
          .filter(([, r]) => access(r))
          .map(([id, r]) => ({
            id,
            name: r.name,
            source: r.source,
            owner: r.owner,
            profile: r.profile,
            access: access(r),
            threads: r.threads,
            caseTitle: r.caseTitle,
            status: r.status,
            counts: dayCounts.map((n) => n * r.factor),
          })),
        sources: Object.keys(catalog),
      };
    },
    accounts: () =>
      accounts.map((id) => ({
        id,
        admin: id === "admin",
        owned: Object.values(records).filter((r) => r.owner === id).length,
      })),
    create({ source, name }) {
      const id = "demo-" + (Object.keys(records).length + 1);
      records[id] = {
        ...record(source, name, actor),
        factor: 0,
        threads: [],
        caseTitle: null,
      };
      return id;
    },
    save(id, value) {
      if (!canEdit(access(records[id]))) throw Error("Read only");
      records[id].profile = value;
    },
    setStatus(id, status) {
      if (canEdit(access(records[id]))) records[id].status = status;
    },
    team(id) {
      const rec = records[id];
      return {
        load: () => Array.from(rec.members, ([user, role]) => ({ user, role })),
        change(user, grant) {
          if (
            !canShare(access(rec)) ||
            !accounts.includes(user) ||
            user === rec.owner ||
            user === "admin"
          )
            throw Error(
              "Choose an existing collaborator other than the owner or administrator.",
            );
          if (grant) rec.members.set(user, grant);
          else rec.members.delete(user);
        },
      };
    },
  };
}
