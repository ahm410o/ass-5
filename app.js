const express = require('express');
const { Sequelize, DataTypes, Model, Op, fn, col } = require('sequelize');

const app = express();
app.use(express.json());

// 1. الاتصال بقاعدة البيانات
const sequelize = new Sequelize('assignment5', 'root', '', {
  host: 'localhost',
  dialect: 'mysql'
});

// ----------------- MODELS -----------------

// User Model
const User = sequelize.define('User', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  name: { 
    type: DataTypes.STRING, 
    allowNull: false,
    validate: {
      checkNameLength(value) {
        if (!value || value.length <= 2) {
          throw new Error('Name must be greater than 2 characters');
        }
      }
    }
  },
  email: { 
    type: DataTypes.STRING, 
    unique: true, 
    allowNull: false,
    validate: { isEmail: { args: true, msg: "Please provide a valid email format" } }
  },
  password: { 
    type: DataTypes.STRING, 
    allowNull: false,
    validate: {
      checkPasswordLength(value) {
        if (value.length <= 6) {
          throw new Error('Password length must be greater than 6 characters');
        }
      }
    }
  },
  role: { type: DataTypes.ENUM('user', 'admin'), defaultValue: 'user' }
}, {
  timestamps: true
});

// Post Model
class Post extends Model {}
Post.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  title: { type: DataTypes.STRING, allowNull: false },
  content: { type: DataTypes.TEXT },
  userId: { type: DataTypes.INTEGER, allowNull: false }
}, {
  sequelize,
  modelName: 'Post',
  timestamps: true,
  paranoid: true
});

// Comment Model
class Comment extends Model {}
Comment.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  content: { type: DataTypes.TEXT, allowNull: false },
  postId: { type: DataTypes.INTEGER, allowNull: false },
  userId: { type: DataTypes.INTEGER, allowNull: false }
}, {
  sequelize,
  modelName: 'Comment',
  timestamps: true
});

// العلاقات بين الجداول
User.hasMany(Post, { foreignKey: 'userId', onDelete: 'CASCADE' });
Post.belongsTo(User, { foreignKey: 'userId' });

User.hasMany(Comment, { foreignKey: 'userId', onDelete: 'CASCADE' });
Comment.belongsTo(User, { foreignKey: 'userId' });

Post.hasMany(Comment, { foreignKey: 'postId', onDelete: 'CASCADE' });
Comment.belongsTo(Post, { foreignKey: 'postId' });


// ----------------- USER APIS -----------------

app.post('/users/signup', async (req, res) => {
  try {
    const { name, email, password, role } = req.body;
    const existingUser = await User.findOne({ where: { email } });
    if (existingUser) return res.status(400).json({ message: "Email already exists." });

    const user = User.build({ name, email, password, role });
    await user.save();
    return res.status(201).json({ message: "User added successfully." });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

app.put('/users/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { name, email, password, role } = req.body;
    await User.upsert({ id, name, email, password, role }, { validate: false });
    return res.status(200).json({ message: "User created or updated successfully" });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

app.get('/users/by-email', async (req, res) => {
  try {
    const { email } = req.query;
    const user = await User.findOne({ where: { email } });
    if (!user) return res.status(404).json({ message: "no user found" });
    return res.status(200).json({ user });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

// تم تعديلها هنا لتصبح بصيغة الجمع /users/:id لتتطابق مع Postman
app.get('/users/:id', async (req, res) => {
  try {
    const user = await User.findByPk(req.params.id, { attributes: { exclude: ['role'] } });
    if (!user) return res.status(404).json({ message: "no user found" });
    return res.status(200).json(user);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});


// ----------------- POST APIS -----------------

app.post('/posts', async (req, res) => {
  try {
    const { title, content, userId } = req.body;
    const post = new Post({ title, content, userId });
    await post.save();
    return res.status(201).json({ message: "Post created successfully." });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

app.delete('/posts/:postId', async (req, res) => {
  try {
    const { postId } = req.params;
    const { userId } = req.body;
    const post = await Post.findByPk(postId);
    if (!post) return res.status(404).json({ message: "Post not found." });
    if (post.userId !== userId) return res.status(403).json({ message: "You are not authorized to delete this post." });

    await post.destroy();
    return res.status(200).json({ message: "Post deleted." });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

app.get('/posts/details', async (req, res) => {
  try {
    const posts = await Post.findAll({
      attributes: ['id', 'title'],
      include: [
        { model: User, attributes: ['name'] },
        { model: Comment, attributes: ['id', 'content'] }
      ]
    });
    return res.status(200).json(posts);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

app.get('/posts/comment-count', async (req, res) => {
  try {
    const posts = await Post.findAll({
      attributes: ['id', 'title', [fn('COUNT', col('Comments.id')), 'commentCount']],
      include: [{ model: Comment, attributes: [] }],
      group: ['Post.id']
    });
    return res.status(200).json(posts);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});


// ----------------- COMMENT APIS -----------------

app.post('/comments', async (req, res) => {
  try {
    await Comment.bulkCreate(req.body.comments);
    return res.status(201).json({ message: "comments created." });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

app.patch('/comments/:commentId', async (req, res) => {
  try {
    const { commentId } = req.params;
    const { userId, content } = req.body;
    const comment = await Comment.findByPk(commentId);
    if (!comment) return res.status(404).json({ message: "comment not found." });
    if (comment.userId !== userId) return res.status(403).json({ message: "You are not authorized to update this comment." });

    comment.content = content;
    await comment.save();
    return res.status(200).json({ message: "Comment updated." });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

app.post('/comments/find-or-create', async (req, res) => {
  try {
    const { postId, userId, content } = req.body;
    const [comment, created] = await Comment.findOrCreate({
      where: { postId, userId, content },
      defaults: { postId, userId, content }
    });
    return res.status(200).json({ comment, created });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

app.get('/comments/search', async (req, res) => {
  try {
    const { word } = req.query;
    const { count, rows: comments } = await Comment.findAndCountAll({
      where: { content: { [Op.like]: `%${word}%` } }
    });
    if (count === 0) return res.status(404).json({ message: "no comments found." });
    return res.status(200).json({ count, comments });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

app.get('/comments/newest/:postId', async (req, res) => {
  try {
    const comments = await Comment.findAll({
      where: { postId: req.params.postId },
      order: [['createdAt', 'DESC']],
      limit: 3
    });
    return res.status(200).json(comments);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

app.get('/comments/details/:id', async (req, res) => {
  try {
    const comment = await Comment.findByPk(req.params.id, {
      include: [
        { model: User, attributes: ['id', 'name', 'email'] },
        { model: Post, attributes: ['id', 'title', 'content'] }
      ]
    });
    if (!comment) return res.status(404).json({ message: "no comment found" });
    return res.status(200).json(comment);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});


// تشغيل السيرفر
sequelize.sync({ alter: true }).then(() => {
  app.listen(3000, () => {
    console.log('Server is running on port 3000');
  });
});