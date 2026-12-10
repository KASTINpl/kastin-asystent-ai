export const roleNames = {
  admin: "Administrator",
  owner: "Owner",
  editor: "Read and write",
  viewer: "Read only",
};
export const canShare = (role) => role === "admin" || role === "owner";
export const canEdit = (role) => canShare(role) || role === "editor";
