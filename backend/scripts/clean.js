const fs = require("fs");
const path = require("path");

// ✅ Safety: only allow in development
if (process.env.NODE_ENV !== "development") {
  console.log("❌ Clean script blocked! Set NODE_ENV=development to allow.");
  process.exit(1);
}

// Folders to delete
const foldersToDelete = [
  path.join(__dirname, "../src/controllers"),
  path.join(__dirname, "../src/routes"),
];

// Confirm before deleting (extra safety)
console.log("⚠️ This will DELETE controllers and routes folders!");
console.log("Type 'yes' to continue:");

process.stdin.setEncoding("utf8");
process.stdin.on("data", (input) => {
  if (input.trim().toLowerCase() === "yes") {
    foldersToDelete.forEach((folder) => {
      if (fs.existsSync(folder)) {
        fs.rmSync(folder, { recursive: true, force: true });
        console.log(`✅ Deleted: ${folder}`);
      } else {
        console.log(`ℹ️ Not found: ${folder}`);
      }
    });

    console.log("🎯 Cleanup complete");
    process.exit(0);
  } else {
    console.log("❌ Aborted");
    process.exit(0);
  }
});
