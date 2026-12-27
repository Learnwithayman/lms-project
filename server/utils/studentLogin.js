// 🔐 Shared student login details for WhatsApp messages (one place for the shared password)
const STUDENT_PASSWORD = "Lwa@123#";

// 🔐 Item 47 step 12a: a student who chose their own password is never sent the shared one
const passwordText = (user) => (user?.passwordKind === 'own' ? 'the one you chose (forgot it? just reply here)' : user?.passwordKind === 'temp' ? 'the temporary one we sent you' : STUDENT_PASSWORD);

// Login block used at the end of every message to a student
const loginBlock = (user) => `🔗 https://lms.learnwithayman.com 

🔐 *Your Login Details:*
*Email:* ${user.email}
*Password:* ${passwordText(user)}
`;

module.exports = { STUDENT_PASSWORD, passwordText, loginBlock };
