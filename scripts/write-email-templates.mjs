// Rewrites the two Supabase email template files from the shared layout (src/lib/emailLayout.js). Run after changing the layout.
import { writeFileSync } from "node:fs";
import { resetPasswordTemplate, inviteTemplate } from "../src/lib/emailLayout.js";
writeFileSync(new URL("../supabase/email-templates/reset-password.html", import.meta.url), resetPasswordTemplate() + "\n");
writeFileSync(new URL("../supabase/email-templates/invite.html", import.meta.url), inviteTemplate() + "\n");
console.log("wrote supabase/email-templates/reset-password.html and invite.html");
