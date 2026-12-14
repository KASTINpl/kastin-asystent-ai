# Project access

A project represents one website. Every account can create several projects. Two projects can use the same public source catalog and still have different IDs, widget links, names, avatars, reply styles and email templates. The administrator configures the model provider once for the installation.

| Role           | Projects in the workspace | Read settings and usage | Change project settings | Add or remove collaborators |
| -------------- | ------------------------- | ----------------------- | ----------------------- | --------------------------- |
| Administrator  | All                       | Yes                     | Yes                     | Yes                         |
| Owner          | Own and shared            | Yes                     | Yes on own projects     | Yes on own projects         |
| Read and write | Shared project            | Yes                     | Yes                     | No                          |
| Read only      | Shared project            | Yes                     | No                      | No                          |

Roles apply per project. An owner of one site can be a viewer of another. Only administrators can browse the account directory. No web role can read provider secrets. The public widget shows its public profile and approved sources to visitors who know its ID. It does not expose owners, team lists, email templates or usage.

## Share a project

1. On a self-hosted installation, sign in at `/manage.html` with your account token. Select the project and choose **Project access**.
2. Enter the exact **account ID** of an existing user and choose **Read only** or **Read and write**. Select **Save access**. No email invitation or public sharing link is created.
3. The collaborator signs in with their own token. They can select **Refresh access** if the workspace was already open.
4. To change the role, select **Change** beside the account, choose the new role and save. **Remove** revokes the grant. The server checks permissions on every new request. Revocation does not erase information already displayed or copied.

On the server, create each user with `npm run user:add -- alex`. To promote an existing account, run `npm run user:role -- alex admin`. Use `npm run user:role -- alex user` to remove administrator status. Account creation never grants administrator rights automatically. Existing owners keep their projects after upgrading from 1.3. Back up the settings database before upgrading.

## Two-minute walkthrough

Open the [demo workspace](https://kastin-asystent-ai.vercel.app/panel.html) and sign in with **demo / demo**.

1. Choose **Alex** under **Demo account**, then select **Clay House Studio**. Open **Project access**. Tara starts with read-only access.
2. Change Tara to **Read and write** and save. Switch to **Tara**, open **Project settings**, and change the assistant name. Tara cannot grant anyone else access.
3. Switch back to **Alex** and remove Tara. Switch to **Tara** again. The studio disappears. **Administrator** still sees every project.

The public account switcher simulates several users in one tab. Signing out or reloading resets the example. Real installations authenticate each person separately and store grants in SQLite or PostgreSQL. Run the account commands inside the API container when using [Compose](vps.md).
