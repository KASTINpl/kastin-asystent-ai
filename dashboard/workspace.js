export function workspace(token) {
  const projects = "/service/projects";
  async function api(url, method = "GET", body) {
    const r = await fetch(url, {
      method,
      credentials: "omit",
      redirect: "error",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!r.ok) {
      const v = await r.json().catch(() => ({}));
      throw Error(v.error || "Check your account and project access.");
    }
    return r.json();
  }
  return {
    list: () => api(projects),
    accounts: async () => (await api("/service/accounts")).accounts,
    create: (data) => api(projects, "POST", data),
    save: (id, value) => api(projects + "/" + id, "PUT", value),
    team(id) {
      const url = projects + "/" + id + "/members";
      return {
        load: async () => (await api(url)).members,
        change: (user, role) =>
          api(
            url + "/" + encodeURIComponent(user),
            role ? "PUT" : "DELETE",
            role ? { role } : undefined,
          ),
      };
    },
  };
}
