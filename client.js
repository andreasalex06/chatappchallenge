const io = require("socket.io-client");
const readline = require("readline");
const crypto = require("crypto");

const socket = io("http://localhost:3000");

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
  prompt: "> ",
});

let targetUsername = "";
let username = "";
const users = new Map();

// Generate RSA key pair
const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: {
    type: "spki",
    format: "pem",
  },
  privateKeyEncoding: {
    type: "pkcs8",
    format: "pem",
  },
});

function encryptMessage(plaintext, targetPublicKey) {
  return crypto.publicEncrypt(
    {
      key: targetPublicKey,
      padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: "sha256",
    },
    Buffer.from(plaintext, "utf8")
  ).toString("base64");
}

function decryptMessage(ciphertext) {
  return crypto.privateDecrypt(
    {
      key: privateKey,
      padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: "sha256",
    },
    Buffer.from(ciphertext, "base64")
  ).toString("utf8");
}

socket.on("connect", () => {
  console.log("Connected to the server");

  rl.question("Enter your username: ", (input) => {
    username = input;
    console.log(`Welcome, ${username} to the chat`);

    socket.emit("registerPublicKey", {
      username,
      publicKey,
    });

    rl.prompt();

    rl.on("line", (message) => {
      const cleanMessage = message.trim();

      if (cleanMessage) {
        const match = cleanMessage.match(/^!secret (\w+)$/);

        if (match) {
          targetUsername = match[1];
          console.log(`Now secretly chatting with ${targetUsername}`);
        } else if (cleanMessage === "!exit") {
          console.log(`No more secretly chatting with ${targetUsername}`);
          targetUsername = "";
        } else {
          if (targetUsername) {
            const targetPublicKey = users.get(targetUsername);

            if (!targetPublicKey) {
              console.log(`User ${targetUsername} not found or has no public key`);
            } else {
              const ciphertext = encryptMessage(cleanMessage, targetPublicKey);

              socket.emit("message", {
                username,
                message: ciphertext,
                targetUsername,
                encrypted: true,
              });
            }
          } else {
            socket.emit("message", {
              username,
              message: cleanMessage,
              targetUsername: "",
              encrypted: false,
            });
          }
        }
      }

      rl.prompt();
    });
  });
});

socket.on("init", (keys) => {
  keys.forEach(([user, key]) => users.set(user, key));
  console.log(`\nThere are currently ${users.size} users in the chat`);
  rl.prompt();
});

socket.on("newUser", (data) => {
  const { username, publicKey } = data;
  users.set(username, publicKey);
  console.log(`${username} join the chat`);
  rl.prompt();
});

socket.on("message", (data) => {
  const {
    username: senderUsername,
    message: senderMessage,
    targetUsername: receiverUsername,
    encrypted,
  } = data;

  if (senderUsername === username) {
    return;
  }

  if (encrypted) {
    if (receiverUsername === username) {
      try {
        const plaintext = decryptMessage(senderMessage);
        console.log(`${senderUsername} -> you (secret): ${plaintext}`);
      } catch (err) {
        console.log(`${senderUsername}: [failed to decrypt message]`);
      }
    } else {
      console.log(`${senderUsername} -> ${receiverUsername}: ${senderMessage}`);
    }
  } else {
    console.log(`${senderUsername}: ${senderMessage}`);
  }

  rl.prompt();
});

socket.on("disconnect", () => {
  console.log("Server disconnected, Exiting...");
  rl.close();
  process.exit(0);
});

rl.on("SIGINT", () => {
  console.log("\nExiting...");
  socket.disconnect();
  rl.close();
  process.exit(0);
});