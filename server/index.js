import express from 'express'
import cors from 'cors'
import multer from 'multer'
import { Queue } from 'bullmq'
import { OpenAIEmbeddings } from '@langchain/openai'
import { QdrantVectorStore } from '@langchain/qdrant'
import dotenv from 'dotenv'

dotenv.config()

const queue = new Queue('file-upload-queue', {
  connection: { host: 'localhost', port: 6379 }
});

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, 'uploads/'),
  filename: (req, file, cb) => {
    const unique = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, `${unique}-${file.originalname}`);
  }
});

const upload = multer({ storage });

const app = express();
app.use(cors());
app.use(express.json());


app.post('/upload/pdf', upload.single('pdf'), async (req, res) => {
  await queue.add('file-ready', {
    fileName: req.file.originalname,
    destination: req.file.destination,
    path: req.file.path,
  });

  res.json({ message: 'uploaded + job sent to queue' });
});


app.get('/chat', async (req, res) => {
  const query = "what is ICSS";

  const embeddings = new OpenAIEmbeddings({
    model: "text-embedding-3-small",
    apiKey: process.env.OPENAI_API_KEY
  });

  const vectorStore = await QdrantVectorStore.fromExistingCollection(
    embeddings,
    {
      url: 'http://localhost:6333',
      collectionName: 'langchainjs-testing'
    }
  );

  const ret = vectorStore.asRetriever({ k: 2 });
  const result = await ret.invoke(query);

  res.json({ result });
});


app.post('/chat/check', async (req, res) => {
  try {
    const { text1, text2, text3 } = req.body;

    if (!text1 || !text2 || !text3) {
      return res.status(400).json({ error: "All 3 fields are required" });
    }

    const embeddings = new OpenAIEmbeddings({
      model: "text-embedding-3-small",
      apiKey: process.env.OPENAI_API_KEY
    });

    const vectorStore = await QdrantVectorStore.fromExistingCollection(
      embeddings,
      {
        url: 'http://localhost:6333',
        collectionName: 'langchainjs-testing'
      }
    );

    const retriever = vectorStore.asRetriever({ k: 3 });

    // Function to verify if query text exists
    const checkText = async (query) => {
      const result = await retriever.invoke(query);

      return result.some(item =>
        item.pageContent?.toLowerCase().includes(query.toLowerCase())
      );
    };

    const r1 = await checkText(text1);
    const r2 = await checkText(text2);
    const r3 = await checkText(text3);

    const finalResult = r1 && r2 && r3;

    return res.json({ answer: finalResult });

  } catch (err) {
    console.error("Error:", err);
    res.status(500).json({ answer: false, error: err.message });
  }
});


app.listen(8000, () => console.log('Server started on 8000'));
