const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const app = express();

app.set('view engine', 'ejs');
app.use(express.static('public'));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// Multer Config
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        const uploadDir = './public/uploads';
        if (!fs.existsSync(uploadDir)) {
            if (!fs.existsSync('./public')) fs.mkdirSync('./public');
            fs.mkdirSync(uploadDir);
        }
        cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
        cb(null, Date.now() + '-' + file.originalname);
    }
});
const upload = multer({ storage: storage });

// Helper: URL থেকে ইমেজ ডাউনলোড করে সার্ভারে সেভ করার ফাংশন
const downloadImageFromUrl = async (url) => {
    try {
        const response = await fetch(url);
        if (!response.ok) return null;
        
        const buffer = await response.arrayBuffer();
        const ext = path.extname(url).split('?')[0] || '.jpg';
        const filename = Date.now() + '-link' + (ext.length < 6 ? ext : '.jpg');
        
        const uploadDir = './public/uploads';
        if (!fs.existsSync(uploadDir)) {
            if (!fs.existsSync('./public')) fs.mkdirSync('./public');
            fs.mkdirSync(uploadDir);
        }
        
        const filePath = path.join(uploadDir, filename);
        fs.writeFileSync(filePath, Buffer.from(buffer));
        return `/uploads/${filename}`;
    } catch (err) {
        console.error('URL থেকে ইমেজ ডাউনলোডে সমস্যা হয়েছে:', err);
        return null;
    }
};

const getData = () => {
    try {
        const data = fs.readFileSync('./data.json', 'utf8');
        return JSON.parse(data);
    } catch (err) {
        return { settings: { whatsappNumber: "8801700000000" }, customers: [], inquiries: [], products: [], slides: [], orders: [] };
    }
};

const saveData = (data) => {
    fs.writeFileSync('./data.json', JSON.stringify(data, null, 2));
};

const categories = ["General Health", "Home & Fitness", "Physiotherapy Equipment"];

// --- Public Routes ---
app.get('/', (req, res) => {
    const db = getData();
    res.render('index', { 
        products: db.products || [], 
        slides: db.slides || [],
        settings: db.settings || { whatsappNumber: "8801700000000" },
        categories: categories 
    });
});

app.post('/api/signup', (req, res) => {
    const db = getData();
    if (!db.customers) db.customers = [];
    const { name, contact, location, password } = req.body;
    if(db.customers.find(c => c.contact === contact)) {
        return res.json({ success: false, message: 'এই নম্বর/ইমেইল দিয়ে ইতিমধ্যে একাউন্ট রয়েছে!' });
    }
    db.customers.push({ id: Date.now(), name, contact, location, password });
    saveData(db);
    res.json({ success: true, message: 'সাইন-আপ সফল হয়েছে! অনুগ্রহ করে লগইন করুন।' });
});

app.post('/api/login', (req, res) => {
    const db = getData();
    const { contact, password } = req.body;
    const user = (db.customers || []).find(c => c.contact === contact && c.password === password);
    if (user) res.json({ success: true, message: `স্বাগতম, ${user.name}!` });
    else res.json({ success: false, message: 'ফোন/ইমেইল অথবা পাসওয়ার্ড ভুল হয়েছে!' });
});

app.post('/api/forgot-password', (req, res) => {
    const db = getData();
    const user = (db.customers || []).find(c => c.contact === req.body.contact);
    if (user) res.json({ success: true, message: `আপনার পাসওয়ার্ডটি হলো: ${user.password}` });
    else res.json({ success: false, message: 'এই ফোন নম্বর/ইমেইলটি ডাটাবেজে পাওয়া যায়নি!' });
});

app.post('/api/inquiry', (req, res) => {
    const db = getData();
    if (!db.inquiries) db.inquiries = [];
    db.inquiries.push({ id: Date.now(), ...req.body, date: new Date().toLocaleString() });
    saveData(db);
    res.json({ success: true, message: 'আপনার ইনকোয়ারি সফলভাবে পাঠানো হয়েছে!' });
});

app.post('/api/checkout', (req, res) => {
    const db = getData();
    if (!db.orders) db.orders = [];
    db.orders.push({ id: 'ORD-' + Date.now(), items: req.body.items, total: req.body.total, status: 'Pending', date: new Date().toLocaleString() });
    saveData(db);
    res.json({ success: true, message: 'অর্ডার সফলভাবে গ্রহন করা হয়েছে!' });
});

// --- Admin C-Panel Routes ---
app.get('/admin', (req, res) => {
    const db = getData();
    res.render('admin/dashboard', { 
        productsCount: (db.products || []).length,
        ordersCount: (db.orders || []).length,
        slidesCount: (db.slides || []).length,
        settings: db.settings || { whatsappNumber: "8801700000000" }
    });
});

// 1. Add Product Page & Action
app.get('/admin/add-product', (req, res) => {
    res.render('admin/add-product', { categories: categories });
});

app.post('/admin/add-product', upload.single('productImage'), async (req, res) => {
    const db = getData();
    const { title, category, price, discount, stock, details, imageUrl } = req.body;
    if (!db.products) db.products = [];

    let finalImage = null;

    if (req.file) {
        finalImage = `/uploads/${req.file.filename}`;
    } else if (imageUrl && imageUrl.trim() !== '') {
        const downloadedPath = await downloadImageFromUrl(imageUrl.trim());
        finalImage = downloadedPath || imageUrl.trim();
    }

    db.products.push({
        id: Date.now(),
        title,
        category,
        price: Number(price),
        discount: Number(discount || 0),
        stock: Number(stock || 0),
        details,
        isBestSelling: true,
        image: finalImage || ''
    });

    saveData(db);
    res.redirect('/admin');
});

// 2. Edit Product Page & Action
app.get('/admin/edit-product/:id', (req, res) => {
    const db = getData();
    const product = (db.products || []).find(p => p.id == req.params.id);
    if (!product) return res.send("প্রোডাক্ট পাওয়া যায়নি!");
    res.render('admin/edit-product', { product, categories: categories });
});

app.post('/admin/edit-product', upload.single('productImage'), async (req, res) => {
    const db = getData();
    const { id, title, category, price, discount, stock, details, imageUrl } = req.body;

    let finalImage = null;

    if (req.file) {
        finalImage = `/uploads/${req.file.filename}`;
    } else if (imageUrl && imageUrl.trim() !== '') {
        const downloadedPath = await downloadImageFromUrl(imageUrl.trim());
        finalImage = downloadedPath || imageUrl.trim();
    }

    const product = (db.products || []).find(p => p.id == id);
    if (product) {
        product.title = title;
        product.category = category;
        product.price = Number(price);
        product.discount = Number(discount || 0);
        product.stock = Number(stock || 0);
        product.details = details;
        if (finalImage) product.image = finalImage;
    }

    saveData(db);
    res.redirect('/admin');
});

// 3. Slides Manager Page & Action
app.get('/admin/slides', (req, res) => {
    const db = getData();
    res.render('admin/slides', { slides: db.slides || [] });
});

app.post('/admin/slides/save', upload.single('slideImage'), async (req, res) => {
    const db = getData();
    const { id, title, subtitle, buttonText, imageUrl, slideLink } = req.body;
    if (!db.slides) db.slides = [];

    let finalImage = null;

    if (req.file) {
        finalImage = `/uploads/${req.file.filename}`;
    } else if (imageUrl && imageUrl.trim() !== '') {
        const downloadedPath = await downloadImageFromUrl(imageUrl.trim());
        finalImage = downloadedPath || imageUrl.trim();
    }

    if (id) {
        const slide = db.slides.find(s => s.id == id);
        if(slide) {
            slide.title = title;
            slide.subtitle = subtitle;
            slide.buttonText = buttonText;
            slide.link = slideLink || '#';
            if (finalImage) slide.image = finalImage;
        }
    } else {
        if (db.slides.length >= 6) return res.send("সর্বোচ্চ ৬টি স্লাইড দেয়া সম্ভব!");
        db.slides.push({ 
            id: Date.now(), 
            title, 
            subtitle, 
            buttonText, 
            image: finalImage || '',
            link: slideLink || '#' 
        });
    }
    saveData(db);
    res.redirect('/admin/slides');
});

// 4. WhatsApp Settings Update
app.post('/admin/settings/whatsapp', (req, res) => {
    const db = getData();
    if (!db.settings) db.settings = {};
    db.settings.whatsappNumber = req.body.whatsappNumber;
    saveData(db);
    res.redirect('/admin');
});

app.listen(3000, () => console.log('Server running on http://localhost:3000'));