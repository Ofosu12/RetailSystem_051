// =============================================
// RETAIL MANAGEMENT SYSTEM 051 - PROFESSIONAL EDITION
// COMPLETE EXPRESS SERVER WITH CUSTOMER SHOP
// UNIQUE CODE: 051 - FULLY FIXED VERSION
// =============================================

const express = require('express');
const session = require('express-session');
const cookieParser = require('cookie-parser');
const cors = require('cors');
const path = require('path');
const sql = require('mssql');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// ========== MIDDLEWARE ==========
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(cors({
    origin: 'http://localhost:3000',
    credentials: true
}));

app.use(express.static(__dirname));

// ========== SESSION CONFIGURATION ==========
app.use(session({
    secret: process.env.SESSION_SECRET || 'retail-system-051-secret',
    resave: false,
    saveUninitialized: false,
    cookie: {
        secure: false,
        httpOnly: true,
        maxAge: 24 * 60 * 60 * 1000
    }
}));

// ========== DATABASE CONNECTION ==========
const dbConfig = {
    server: 'DESKTOP-NO4AOUH\\SQLEXPRESS',
    database: 'RetailDB_051',
    user: 'sa',
    password: 'admin051',
    options: {
        trustServerCertificate: true,
        enableArithAbort: true,
        encrypt: false,
        connectTimeout: 30000
    },
    pool: {
        max: 10,
        min: 2,
        idleTimeoutMillis: 30000
    }
};

const pool = new sql.ConnectionPool(dbConfig);
const poolConnect = pool.connect();

let isDbConnected = false;

poolConnect.then(() => {
    isDbConnected = true;
    console.log('✅ Connected to SQL Server database: RetailDB_051');
}).catch(err => {
    isDbConnected = false;
    console.error('❌ Database connection failed:', err.message);
});

// ========== AUTHENTICATION MIDDLEWARE ==========
const requireAuth = (req, res, next) => {
    if (!req.session.user) {
        return res.status(401).json({ error: 'Unauthorized' });
    }
    next();
};

const requireRole = (roles) => {
    return (req, res, next) => {
        if (!req.session.user) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        if (!roles.includes(req.session.user.role_type)) {
            return res.status(403).json({ error: 'Forbidden' });
        }
        next();
    };
};

// ========== TEST ENDPOINT ==========
app.get('/api/test', (req, res) => {
    res.json({ 
        success: true, 
        message: 'Server is working!',
        time: new Date().toISOString(),
        dbConnected: isDbConnected 
    });
});

// ========== LOGIN ENDPOINT ==========
app.post('/api/login', async (req, res) => {
    try {
        if (!isDbConnected) {
            return res.status(503).json({ error: 'Database unavailable' });
        }

        const { username, password } = req.body;
        
        if (!username || !password) {
            return res.status(400).json({ error: 'Username and password required' });
        }

        console.log(`Login attempt: ${username}`);

        const result = await pool.request()
            .input('username', sql.VarChar, username)
            .query(`
                SELECT employee_id, username, first_name, last_name, role_type, is_active
                FROM Employees_051
                WHERE username = @username
            `);

        if (result.recordset.length === 0) {
            console.log(`User not found: ${username}`);
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        const user = result.recordset[0];
        
        if (!user.is_active && user.role_type !== 'Guest') {
            return res.status(401).json({ error: 'Account is disabled' });
        }
        
        console.log(`Login successful: ${user.username} (${user.role_type})`);

        if (user.role_type !== 'Guest') {
            try {
                await pool.request()
                    .input('employee_id', sql.Int, user.employee_id)
                    .query('UPDATE Employees_051 SET last_login = GETDATE() WHERE employee_id = @employee_id');
            } catch (updateError) {
                console.error('Failed to update last login:', updateError);
            }
        }

        req.session.user = {
            id: user.employee_id,
            username: user.username,
            name: `${user.first_name} ${user.last_name}`,
            role_type: user.role_type
        };
        
        req.session.save((err) => {
            if (err) {
                console.error('Session save error:', err);
                return res.status(500).json({ error: 'Session error' });
            }
            
            res.json({ success: true, user: req.session.user });
            
            if (user.role_type !== 'Guest') {
                setImmediate(() => {
                    pool.request()
                        .input('username', sql.VarChar, user.username)
                        .input('action_type', sql.VarChar, 'LOGIN')
                        .input('table_name', sql.VarChar, 'Employees_051')
                        .input('record_id', sql.Int, user.employee_id)
                        .input('new_value', sql.VarChar, `User logged in`)
                        .query(`
                            INSERT INTO Audit_Log_051 (username, action_type, table_name, record_id, new_value)
                            VALUES (@username, @action_type, @table_name, @record_id, @new_value)
                        `)
                        .catch(err => console.error('Failed to log login activity:', err));
                });
            }
        });

    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Logout
app.post('/api/logout', (req, res) => {
    req.session.destroy((err) => {
        if (err) {
            console.error('Logout error:', err);
            return res.status(500).json({ error: 'Logout failed' });
        }
        res.json({ success: true });
    });
});

// Get current user
app.get('/api/user', (req, res) => {
    if (req.session.user) {
        res.json({ user: req.session.user });
    } else {
        res.status(401).json({ error: 'Not authenticated' });
    }
});

// Check session
app.get('/api/check-session', (req, res) => {
    res.json({ 
        hasSession: !!req.session.user,
        user: req.session.user || null,
        sessionID: req.sessionID
    });
});

// ========== PRODUCT CRUD OPERATIONS - FIXED ==========

// Get all products
app.get('/api/products', async (req, res) => {
    try {
        if (!isDbConnected) return res.status(503).json({ error: 'Database unavailable' });
        const result = await pool.request().query('SELECT * FROM Products_051 ORDER BY product_id');
        res.json(result.recordset);
    } catch (error) {
        console.error('Products error:', error);
        res.status(500).json({ error: 'Failed to fetch products' });
    }
});

// Get single product by ID - FIXED VALIDATION
app.get('/api/products/:id', async (req, res) => {
    try {
        if (!isDbConnected) {
            return res.status(503).json({ error: 'Database unavailable' });
        }
        
        const { id } = req.params;
        
        // Validate that id is a number
        const productId = parseInt(id);
        if (isNaN(productId) || productId <= 0) {
            return res.status(400).json({ error: 'Invalid product ID. Must be a positive number.' });
        }

        console.log(`Fetching product with ID: ${productId}`);
        
        const result = await pool.request()
            .input('product_id', sql.Int, productId)
            .query('SELECT * FROM Products_051 WHERE product_id = @product_id');
            
        if (result.recordset.length === 0) {
            return res.status(404).json({ error: 'Product not found' });
        }
        
        res.json(result.recordset[0]);
        
    } catch (error) {
        console.error('❌ Get product error:', error);
        res.status(500).json({ error: 'Failed to fetch product' });
    }
});

// Add new product - FIXED DECIMAL PRECISION
app.post('/api/products', requireRole(['Admin', 'Manager']), async (req, res) => {
    try {
        if (!isDbConnected) return res.status(503).json({ error: 'Database unavailable' });
        
        const { product_name, category, unit_price, stock_quantity, reorder_level } = req.body;
        
        // Validate inputs
        if (!product_name || !unit_price || stock_quantity === undefined) {
            return res.status(400).json({ error: 'Missing required fields' });
        }
        
        const result = await pool.request()
            .input('product_name', sql.VarChar, product_name)
            .input('category', sql.VarChar, category || null)
            .input('unit_price', sql.Decimal(10,2), parseFloat(unit_price))
            .input('stock_quantity', sql.Int, parseInt(stock_quantity))
            .input('reorder_level', sql.Int, parseInt(reorder_level) || 10)
            .query(`
                INSERT INTO Products_051 (product_name, category, unit_price, stock_quantity, reorder_level)
                OUTPUT INSERTED.*
                VALUES (@product_name, @category, @unit_price, @stock_quantity, @reorder_level)
            `);
            
        res.json({ success: true, product: result.recordset[0] });
        
    } catch (error) {
        console.error('Add product error:', error);
        res.status(500).json({ error: 'Failed to add product' });
    }
});

// Update product - FIXED VALIDATION
app.put('/api/products/:id', requireRole(['Admin', 'Manager']), async (req, res) => {
    try {
        if (!isDbConnected) return res.status(503).json({ error: 'Database unavailable' });
        
        const { id } = req.params;
        
        // Validate that id is a number
        const productId = parseInt(id);
        if (isNaN(productId) || productId <= 0) {
            return res.status(400).json({ error: 'Invalid product ID. Must be a positive number.' });
        }
        
        const { product_name, category, unit_price, stock_quantity, reorder_level } = req.body;
        
        // Validate inputs
        if (!product_name || !unit_price || stock_quantity === undefined) {
            return res.status(400).json({ error: 'Missing required fields' });
        }
        
        const result = await pool.request()
            .input('product_id', sql.Int, productId)
            .input('product_name', sql.VarChar, product_name)
            .input('category', sql.VarChar, category || null)
            .input('unit_price', sql.Decimal(10,2), parseFloat(unit_price))
            .input('stock_quantity', sql.Int, parseInt(stock_quantity))
            .input('reorder_level', sql.Int, parseInt(reorder_level) || 10)
            .query(`
                UPDATE Products_051
                SET product_name = @product_name,
                    category = @category,
                    unit_price = @unit_price,
                    stock_quantity = @stock_quantity,
                    reorder_level = @reorder_level
                WHERE product_id = @product_id;
                
                SELECT * FROM Products_051 WHERE product_id = @product_id;
            `);
            
        if (result.recordset.length === 0) {
            return res.status(404).json({ error: 'Product not found' });
        }
        
        // Log the update
        await pool.request()
            .input('username', sql.VarChar, req.session.user.username)
            .input('action_type', sql.VarChar, 'PRODUCT_UPDATE')
            .input('table_name', sql.VarChar, 'Products_051')
            .input('record_id', sql.Int, productId)
            .input('new_value', sql.VarChar, `Updated product: ${product_name}`)
            .query(`
                INSERT INTO Audit_Log_051 (username, action_type, table_name, record_id, new_value)
                VALUES (@username, @action_type, @table_name, @record_id, @new_value)
            `);
            
        res.json({ success: true, product: result.recordset[0] });
        
    } catch (error) {
        console.error('❌ Update product error:', error);
        res.status(500).json({ error: 'Failed to update product' });
    }
});

// Delete product - FIXED VALIDATION
app.delete('/api/products/:id', requireRole(['Admin', 'Manager']), async (req, res) => {
    try {
        if (!isDbConnected) return res.status(503).json({ error: 'Database unavailable' });
        
        const { id } = req.params;
        
        // Validate that id is a number
        const productId = parseInt(id);
        if (isNaN(productId) || productId <= 0) {
            return res.status(400).json({ error: 'Invalid product ID. Must be a positive number.' });
        }
        
        // Check if product is used in any sales
        const checkResult = await pool.request()
            .input('product_id', sql.Int, productId)
            .query('SELECT COUNT(*) as count FROM Sale_Items_051 WHERE product_id = @product_id');
            
        if (checkResult.recordset[0].count > 0) {
            return res.status(400).json({ error: 'Cannot delete product with existing sales' });
        }
        
        const result = await pool.request()
            .input('product_id', sql.Int, productId)
            .query('DELETE FROM Products_051 WHERE product_id = @product_id');
            
        if (result.rowsAffected[0] === 0) {
            return res.status(404).json({ error: 'Product not found' });
        }
        
        // Log the deletion
        await pool.request()
            .input('username', sql.VarChar, req.session.user.username)
            .input('action_type', sql.VarChar, 'PRODUCT_DELETE')
            .input('table_name', sql.VarChar, 'Products_051')
            .input('record_id', sql.Int, productId)
            .input('new_value', sql.VarChar, `Deleted product ID: ${productId}`)
            .query(`
                INSERT INTO Audit_Log_051 (username, action_type, table_name, record_id, new_value)
                VALUES (@username, @action_type, @table_name, @record_id, @new_value)
            `);
            
        res.json({ success: true, message: 'Product deleted successfully' });
        
    } catch (error) {
        console.error('❌ Delete product error:', error);
        res.status(500).json({ error: 'Failed to delete product' });
    }
});

// Get low stock products
app.get('/api/products/low-stock', async (req, res) => {
    try {
        if (!isDbConnected) return res.status(503).json({ error: 'Database unavailable' });
        const result = await pool.request().query('SELECT * FROM Products_051 WHERE stock_quantity <= reorder_level');
        res.json(result.recordset);
    } catch (error) {
        console.error('Low stock error:', error);
        res.status(500).json({ error: 'Failed to fetch low stock' });
    }
});

// Update stock - FIXED VALIDATION
app.put('/api/products/:id/stock', requireRole(['Admin', 'Manager']), async (req, res) => {
    try {
        if (!isDbConnected) return res.status(503).json({ error: 'Database unavailable' });
        
        const { id } = req.params;
        const { quantity_change, reason } = req.body;

        // Validate that id is a number
        const productId = parseInt(id);
        if (isNaN(productId) || productId <= 0) {
            return res.status(400).json({ error: 'Invalid product ID. Must be a positive number.' });
        }

        const result = await pool.request()
            .input('p_product_id', sql.Int, productId)
            .input('p_quantity_change', sql.Int, parseInt(quantity_change))
            .input('p_reason', sql.VarChar(50), reason)
            .output('p_new_stock', sql.Int)
            .output('p_status', sql.VarChar(100))
            .execute('UpdateProductStock_051');

        res.json({
            success: true,
            new_stock: result.output.p_new_stock,
            message: result.output.p_status
        });

    } catch (error) {
        console.error('Stock update error:', error);
        res.status(500).json({ error: 'Failed to update stock' });
    }
});

// ========== CUSTOMERS CRUD OPERATIONS - FIXED ==========

// Get all customers
app.get('/api/customers', async (req, res) => {
    try {
        if (!isDbConnected) return res.status(503).json({ error: 'Database unavailable' });
        const result = await pool.request().query('SELECT * FROM Customers_051 ORDER BY customer_id');
        res.json(result.recordset);
    } catch (error) {
        console.error('Customers error:', error);
        res.status(500).json({ error: 'Failed to fetch customers' });
    }
});

// Get single customer by ID - FIXED VALIDATION
app.get('/api/customers/:id', async (req, res) => {
    try {
        if (!isDbConnected) return res.status(503).json({ error: 'Database unavailable' });
        
        const { id } = req.params;
        
        // Validate that id is a number
        const customerId = parseInt(id);
        if (isNaN(customerId) || customerId <= 0) {
            return res.status(400).json({ error: 'Invalid customer ID. Must be a positive number.' });
        }
        
        const result = await pool.request()
            .input('customer_id', sql.Int, customerId)
            .query('SELECT * FROM Customers_051 WHERE customer_id = @customer_id');
            
        if (result.recordset.length === 0) {
            return res.status(404).json({ error: 'Customer not found' });
        }
        
        res.json(result.recordset[0]);
        
    } catch (error) {
        console.error('Get customer error:', error);
        res.status(500).json({ error: 'Failed to fetch customer' });
    }
});

// Add new customer
app.post('/api/customers', requireRole(['Admin', 'Manager', 'Staff']), async (req, res) => {
    try {
        if (!isDbConnected) return res.status(503).json({ error: 'Database unavailable' });
        const { first_name, last_name, email, phone } = req.body;

        // Validate inputs
        if (!first_name || !last_name || !email) {
            return res.status(400).json({ error: 'First name, last name and email are required' });
        }

        const result = await pool.request()
            .input('first_name', sql.VarChar, first_name)
            .input('last_name', sql.VarChar, last_name)
            .input('email', sql.VarChar, email)
            .input('phone', sql.VarChar, phone || null)
            .query(`
                INSERT INTO Customers_051 (first_name, last_name, email, phone, registration_date, loyalty_points)
                OUTPUT INSERTED.*
                VALUES (@first_name, @last_name, @email, @phone, GETDATE(), 0)
            `);

        res.json({ success: true, customer: result.recordset[0] });

    } catch (error) {
        console.error('Add customer error:', error);
        res.status(500).json({ error: 'Failed to add customer' });
    }
});

// Update customer - FIXED VALIDATION
app.put('/api/customers/:id', requireRole(['Admin', 'Manager', 'Staff']), async (req, res) => {
    try {
        if (!isDbConnected) return res.status(503).json({ error: 'Database unavailable' });
        
        const { id } = req.params;
        
        // Validate that id is a number
        const customerId = parseInt(id);
        if (isNaN(customerId) || customerId <= 0) {
            return res.status(400).json({ error: 'Invalid customer ID. Must be a positive number.' });
        }
        
        const { first_name, last_name, email, phone } = req.body;
        
        // Validate inputs
        if (!first_name || !last_name || !email) {
            return res.status(400).json({ error: 'First name, last name and email are required' });
        }
        
        const result = await pool.request()
            .input('customer_id', sql.Int, customerId)
            .input('first_name', sql.VarChar, first_name)
            .input('last_name', sql.VarChar, last_name)
            .input('email', sql.VarChar, email)
            .input('phone', sql.VarChar, phone || null)
            .query(`
                UPDATE Customers_051
                SET first_name = @first_name,
                    last_name = @last_name,
                    email = @email,
                    phone = @phone
                WHERE customer_id = @customer_id;
                
                SELECT * FROM Customers_051 WHERE customer_id = @customer_id;
            `);
            
        if (result.recordset.length === 0) {
            return res.status(404).json({ error: 'Customer not found' });
        }
        
        res.json({ success: true, customer: result.recordset[0] });
        
    } catch (error) {
        console.error('Update customer error:', error);
        res.status(500).json({ error: 'Failed to update customer' });
    }
});

// Delete customer - FIXED VALIDATION
app.delete('/api/customers/:id', requireRole(['Admin', 'Manager']), async (req, res) => {
    try {
        if (!isDbConnected) return res.status(503).json({ error: 'Database unavailable' });
        
        const { id } = req.params;
        
        // Validate that id is a number
        const customerId = parseInt(id);
        if (isNaN(customerId) || customerId <= 0) {
            return res.status(400).json({ error: 'Invalid customer ID. Must be a positive number.' });
        }
        
        // Check if customer has any sales
        const checkResult = await pool.request()
            .input('customer_id', sql.Int, customerId)
            .query('SELECT COUNT(*) as count FROM Sales_051 WHERE customer_id = @customer_id');
            
        if (checkResult.recordset[0].count > 0) {
            return res.status(400).json({ error: 'Cannot delete customer with existing sales' });
        }
        
        const result = await pool.request()
            .input('customer_id', sql.Int, customerId)
            .query('DELETE FROM Customers_051 WHERE customer_id = @customer_id');
            
        if (result.rowsAffected[0] === 0) {
            return res.status(404).json({ error: 'Customer not found' });
        }
        
        res.json({ success: true, message: 'Customer deleted successfully' });
        
    } catch (error) {
        console.error('Delete customer error:', error);
        res.status(500).json({ error: 'Failed to delete customer' });
    }
});

// Get customer tier - FIXED VALIDATION
app.get('/api/customers/:id/tier', async (req, res) => {
    try {
        if (!isDbConnected) return res.status(503).json({ error: 'Database unavailable' });
        
        const { id } = req.params;
        
        // Validate that id is a number
        const customerId = parseInt(id);
        if (isNaN(customerId) || customerId <= 0) {
            return res.status(400).json({ error: 'Invalid customer ID. Must be a positive number.' });
        }

        const result = await pool.request()
            .input('p_customer_id', sql.Int, customerId)
            .query('SELECT dbo.GetCustomerTier_051(@p_customer_id) as tier');

        res.json({ tier: result.recordset[0].tier || 'Bronze' });

    } catch (error) {
        console.error('Tier error:', error);
        res.status(500).json({ error: 'Failed to get customer tier' });
    }
});

// ========== SALES ENDPOINTS - FIXED ==========

// Process sale - FIXED VALIDATION
app.post('/api/sales', requireAuth, async (req, res) => {
    try {
        if (!isDbConnected) return res.status(503).json({ error: 'Database unavailable' });
        
        const { customer_id, product_ids, quantities, payment_method } = req.body;

        // Validate inputs
        if (!product_ids || !quantities || !payment_method) {
            return res.status(400).json({ error: 'Missing required fields' });
        }

        const result = await pool.request()
            .input('p_customer_id', sql.Int, customer_id ? parseInt(customer_id) : null)
            .input('p_employee_id', sql.Int, req.session.user.id)
            .input('p_product_ids', sql.VarChar(255), product_ids)
            .input('p_quantities', sql.VarChar(255), quantities)
            .input('p_payment_method', sql.VarChar(30), payment_method)
            .output('p_sale_id', sql.Int)
            .output('p_total_amount', sql.Decimal(10,2))
            .output('p_status_message', sql.VarChar(100))
            .execute('ProcessSale_051');

        if (result.output.p_sale_id) {
            res.json({
                success: true,
                sale_id: result.output.p_sale_id,
                total: result.output.p_total_amount,
                message: result.output.p_status_message
            });
        } else {
            res.status(400).json({ success: false, message: result.output.p_status_message });
        }

    } catch (error) {
        console.error('Sale error:', error);
        res.status(500).json({ error: 'Failed to process sale' });
    }
});

// Get recent sales
app.get('/api/sales/recent', async (req, res) => {
    try {
        if (!isDbConnected) return res.status(503).json({ error: 'Database unavailable' });
        const result = await pool.request()
            .query(`
                SELECT TOP 20
                    s.sale_id, 
                    s.sale_date, 
                    s.total_amount, 
                    s.payment_method,
                    c.first_name + ' ' + c.last_name as customer_name,
                    e.first_name + ' ' + e.last_name as employee_name
                FROM Sales_051 s
                LEFT JOIN Customers_051 c ON s.customer_id = c.customer_id
                JOIN Employees_051 e ON s.employee_id = e.employee_id
                ORDER BY s.sale_date DESC
            `);
        res.json(result.recordset);
    } catch (error) {
        console.error('Recent sales error:', error);
        res.status(500).json({ error: 'Failed to fetch recent sales' });
    }
});

// Get sale items - FIXED VALIDATION
app.get('/api/sales/:id/items', async (req, res) => {
    try {
        if (!isDbConnected) return res.status(503).json({ error: 'Database unavailable' });
        
        const { id } = req.params;
        
        // Validate that id is a number
        const saleId = parseInt(id);
        if (isNaN(saleId) || saleId <= 0) {
            return res.status(400).json({ error: 'Invalid sale ID. Must be a positive number.' });
        }
        
        const result = await pool.request()
            .input('sale_id', sql.Int, saleId)
            .query(`
                SELECT 
                    si.quantity,
                    si.unit_price,
                    si.subtotal,
                    p.product_name,
                    p.category
                FROM Sale_Items_051 si
                JOIN Products_051 p ON si.product_id = p.product_id
                WHERE si.sale_id = @sale_id
            `);
            
        res.json(result.recordset);
        
    } catch (error) {
        console.error('Error fetching sale items:', error);
        res.status(500).json({ error: 'Failed to fetch sale items' });
    }
});

// Get daily sales
app.get('/api/sales/daily', async (req, res) => {
    try {
        if (!isDbConnected) return res.status(503).json({ error: 'Database unavailable' });
        const { date } = req.query;
        const saleDate = date || new Date().toISOString().split('T')[0];

        const result = await pool.request()
            .input('p_sale_date', sql.Date, saleDate)
            .query('SELECT dbo.GetDailySales_051(@p_sale_date) as total');

        res.json({ date: saleDate, total: result.recordset[0].total || 0 });

    } catch (error) {
        console.error('Daily sales error:', error);
        res.status(500).json({ error: 'Failed to get daily sales' });
    }
});

// Generate sales report
app.get('/api/sales/report', requireRole(['Admin', 'Manager']), async (req, res) => {
    try {
        if (!isDbConnected) return res.status(503).json({ error: 'Database unavailable' });
        const { start_date, end_date, category } = req.query;

        const result = await pool.request()
            .input('p_start_date', sql.Date, start_date)
            .input('p_end_date', sql.Date, end_date)
            .input('p_category', sql.VarChar(50), category || null)
            .execute('GenerateSalesReport_051');

        res.json(result.recordset);

    } catch (error) {
        console.error('Report error:', error);
        res.status(500).json({ error: 'Failed to generate report' });
    }
});

// ========== EMPLOYEES ENDPOINTS - FIXED ==========

// Get all employees
app.get('/api/employees', requireRole(['Admin', 'Manager']), async (req, res) => {
    try {
        if (!isDbConnected) return res.status(503).json({ error: 'Database unavailable' });
        const result = await pool.request()
            .query('SELECT employee_id, username, first_name, last_name, email, job_title, role_type FROM Employees_051 WHERE is_active = 1');
        res.json(result.recordset);
    } catch (error) {
        console.error('Employees error:', error);
        res.status(500).json({ error: 'Failed to fetch employees' });
    }
});

// Get single employee - FIXED VALIDATION
app.get('/api/employees/:id', requireRole(['Admin', 'Manager']), async (req, res) => {
    try {
        if (!isDbConnected) return res.status(503).json({ error: 'Database unavailable' });
        
        const { id } = req.params;
        
        // Validate that id is a number
        const employeeId = parseInt(id);
        if (isNaN(employeeId) || employeeId <= 0) {
            return res.status(400).json({ error: 'Invalid employee ID. Must be a positive number.' });
        }
        
        const result = await pool.request()
            .input('employee_id', sql.Int, employeeId)
            .query('SELECT employee_id, username, first_name, last_name, email, job_title, role_type FROM Employees_051 WHERE employee_id = @employee_id AND is_active = 1');
            
        if (result.recordset.length === 0) {
            return res.status(404).json({ error: 'Employee not found' });
        }
        
        res.json(result.recordset[0]);
        
    } catch (error) {
        console.error('Get employee error:', error);
        res.status(500).json({ error: 'Failed to fetch employee' });
    }
});

// Calculate bonus - FIXED VALIDATION
app.get('/api/employees/:id/bonus', requireRole(['Admin', 'Manager']), async (req, res) => {
    try {
        if (!isDbConnected) return res.status(503).json({ error: 'Database unavailable' });
        
        const { id } = req.params;
        const { rating } = req.query;

        // Validate that id is a number
        const employeeId = parseInt(id);
        if (isNaN(employeeId) || employeeId <= 0) {
            return res.status(400).json({ error: 'Invalid employee ID. Must be a positive number.' });
        }

        const result = await pool.request()
            .input('p_employee_id', sql.Int, employeeId)
            .input('p_performance_rating', sql.Int, parseInt(rating) || 3)
            .output('p_bonus_amount', sql.Decimal(10,2))
            .output('p_bonus_message', sql.VarChar(100))
            .execute('CalculateEmployeeBonus_051');

        res.json({
            bonus: result.output.p_bonus_amount || 0,
            message: result.output.p_bonus_message
        });

    } catch (error) {
        console.error('Bonus error:', error);
        res.status(500).json({ error: 'Failed to calculate bonus' });
    }
});

// ========== DASHBOARD STATS ==========
app.get('/api/dashboard/stats', async (req, res) => {
    try {
        if (!isDbConnected) return res.status(503).json({ error: 'Database unavailable' });
        const result = await pool.request()
            .query(`
                SELECT 
                    (SELECT COUNT(*) FROM Products_051) as total_products,
                    (SELECT COUNT(*) FROM Customers_051) as total_customers,
                    (SELECT COUNT(*) FROM Employees_051 WHERE is_active = 1) as active_employees,
                    (SELECT COUNT(*) FROM Products_051 WHERE stock_quantity <= reorder_level) as low_stock_count,
                    ISNULL((SELECT SUM(total_amount) FROM Sales_051 WHERE CAST(sale_date AS DATE) = CAST(GETDATE() AS DATE)), 0) as today_sales
            `);

        res.json(result.recordset[0]);

    } catch (error) {
        console.error('Stats error:', error);
        res.status(500).json({ error: 'Failed to fetch stats' });
    }
});

// ========== INVENTORY FUNCTIONS ==========
app.get('/api/inventory/value', async (req, res) => {
    try {
        if (!isDbConnected) return res.status(503).json({ error: 'Database unavailable' });
        const { category } = req.query;

        const result = await pool.request()
            .input('p_category', sql.VarChar(50), category || null)
            .query('SELECT dbo.GetInventoryValue_051(@p_category) as total');

        res.json({ value: result.recordset[0].total || 0 });

    } catch (error) {
        console.error('Inventory value error:', error);
        res.status(500).json({ error: 'Failed to get inventory value' });
    }
});

// Get profit margin - FIXED VALIDATION
app.get('/api/products/:id/margin', async (req, res) => {
    try {
        if (!isDbConnected) return res.status(503).json({ error: 'Database unavailable' });
        
        const { id } = req.params;
        
        // Validate that id is a number
        const productId = parseInt(id);
        if (isNaN(productId) || productId <= 0) {
            return res.status(400).json({ error: 'Invalid product ID. Must be a positive number.' });
        }

        const result = await pool.request()
            .input('p_product_id', sql.Int, productId)
            .query('SELECT dbo.GetProfitMargin_051(@p_product_id) as margin');

        res.json({ margin: result.recordset[0].margin || 0 });

    } catch (error) {
        console.error('Margin error:', error);
        res.status(500).json({ error: 'Failed to get profit margin' });
    }
});

// ========== BUSINESS SUMMARY ==========
app.get('/api/business/summary', async (req, res) => {
    try {
        if (!isDbConnected) return res.status(503).json({ error: 'Database unavailable' });
        
        const monthlySales = await pool.request()
            .query(`
                SELECT ISNULL(SUM(total_amount), 0) as total
                FROM Sales_051
                WHERE MONTH(sale_date) = MONTH(GETDATE())
                AND YEAR(sale_date) = YEAR(GETDATE())
            `);
        
        const topProducts = await pool.request()
            .query(`
                SELECT TOP 5
                    p.product_name,
                    SUM(si.quantity) as total_sold,
                    SUM(si.subtotal) as revenue
                FROM Sale_Items_051 si
                JOIN Products_051 p ON si.product_id = p.product_id
                GROUP BY p.product_name
                ORDER BY total_sold DESC
            `);
        
        const customerGrowth = await pool.request()
            .query(`
                SELECT 
                    COUNT(*) as total_customers,
                    SUM(CASE WHEN registration_date >= DATEADD(month, -1, GETDATE()) THEN 1 ELSE 0 END) as new_customers
                FROM Customers_051
            `);
        
        res.json({
            monthly_sales: monthlySales.recordset[0].total,
            top_products: topProducts.recordset,
            customer_stats: customerGrowth.recordset[0]
        });
        
    } catch (error) {
        console.error('Business summary error:', error);
        res.status(500).json({ error: 'Failed to fetch business summary' });
    }
});

// ========== AUDIT LOGS ==========
app.get('/api/audit-logs', requireRole(['Admin']), async (req, res) => {
    try {
        if (!isDbConnected) return res.status(503).json({ error: 'Database unavailable' });
        const result = await pool.request()
            .query(`
                SELECT TOP 100 
                    log_id, username, action_type, table_name, 
                    record_id, new_value, action_timestamp
                FROM Audit_Log_051 
                ORDER BY action_timestamp DESC
            `);

        res.json(result.recordset);

    } catch (error) {
        console.error('Audit log error:', error);
        res.status(500).json({ error: 'Failed to fetch audit logs' });
    }
});

// ========== BACKUP ==========
app.post('/api/backup', requireRole(['Admin']), async (req, res) => {
    try {
        if (!isDbConnected) return res.status(503).json({ error: 'Database unavailable' });
        await pool.request().execute('CreateDatabaseBackup_051');

        await pool.request()
            .input('username', sql.VarChar, req.session.user.username)
            .input('action_type', sql.VarChar, 'BACKUP')
            .input('table_name', sql.VarChar, 'DATABASE')
            .input('new_value', sql.VarChar, `Backup created by ${req.session.user.username}`)
            .query(`
                INSERT INTO Audit_Log_051 (username, action_type, table_name, new_value)
                VALUES (@username, @action_type, @table_name, @new_value)
            `);

        res.json({ success: true, message: 'Backup created successfully' });

    } catch (error) {
        console.error('Backup error:', error);
        res.status(500).json({ error: 'Failed to create backup' });
    }
});

// ========== CUSTOMER SHOPPING ENDPOINTS ==========

// Get products for shop
app.get('/api/shop/products', async (req, res) => {
    try {
        if (!isDbConnected) return res.status(503).json({ error: 'Database unavailable' });
        const result = await pool.request().query('SELECT product_id, product_name, category, unit_price, stock_quantity FROM Products_051 WHERE stock_quantity > 0 ORDER BY product_id');
        res.json(result.recordset);
    } catch (error) {
        console.error('Shop products error:', error);
        res.status(500).json({ error: 'Failed to fetch products' });
    }
});

// Place customer order - FIXED VALIDATION
app.post('/api/customer/order', async (req, res) => {
    try {
        if (!isDbConnected) return res.status(503).json({ error: 'Database unavailable' });
        
        const { customer_name, customer_email, customer_phone, payment_method, items } = req.body;
        
        if (!customer_name || !customer_phone || !items || items.length === 0) {
            return res.status(400).json({ error: 'Missing required fields' });
        }
        
        const transaction = new sql.Transaction(pool);
        await transaction.begin();
        
        try {
            let totalAmount = 0;
            for (const item of items) {
                totalAmount += parseFloat(item.unit_price) * parseInt(item.quantity);
            }
            
            const orderResult = await transaction.request()
                .input('customer_name', sql.VarChar, customer_name)
                .input('customer_email', sql.VarChar, customer_email || null)
                .input('customer_phone', sql.VarChar, customer_phone)
                .input('total_amount', sql.Decimal(10,2), totalAmount)
                .input('payment_method', sql.VarChar, payment_method)
                .query(`
                    INSERT INTO Orders_051 (customer_name, customer_email, customer_phone, total_amount, payment_method, payment_status, order_status)
                    OUTPUT INSERTED.order_id
                    VALUES (@customer_name, @customer_email, @customer_phone, @total_amount, @payment_method, 'Paid', 'Processing')
                `);
            
            const orderId = orderResult.recordset[0].order_id;
            
            for (const item of items) {
                // Validate item
                const productId = parseInt(item.product_id);
                const quantity = parseInt(item.quantity);
                const unitPrice = parseFloat(item.unit_price);
                
                if (isNaN(productId) || isNaN(quantity) || isNaN(unitPrice)) {
                    throw new Error('Invalid item data');
                }
                
                // Check stock
                const stockCheck = await transaction.request()
                    .input('product_id', sql.Int, productId)
                    .query('SELECT stock_quantity FROM Products_051 WHERE product_id = @product_id');
                
                if (stockCheck.recordset[0].stock_quantity < quantity) {
                    throw new Error(`Insufficient stock for product ID: ${productId}`);
                }
                
                // Insert order item
                await transaction.request()
                    .input('order_id', sql.Int, orderId)
                    .input('product_id', sql.Int, productId)
                    .input('quantity', sql.Int, quantity)
                    .input('unit_price', sql.Decimal(10,2), unitPrice)
                    .input('subtotal', sql.Decimal(10,2), unitPrice * quantity)
                    .query(`
                        INSERT INTO Order_Items_051 (order_id, product_id, quantity, unit_price, subtotal)
                        VALUES (@order_id, @product_id, @quantity, @unit_price, @subtotal)
                    `);
                
                // Update stock
                await transaction.request()
                    .input('product_id', sql.Int, productId)
                    .input('quantity', sql.Int, quantity)
                    .query('UPDATE Products_051 SET stock_quantity = stock_quantity - @quantity WHERE product_id = @product_id');
            }
            
            await transaction.commit();
            
            if (req.session.user) {
                await pool.request()
                    .input('username', sql.VarChar, req.session.user.username)
                    .input('action_type', sql.VarChar, 'CUSTOMER_ORDER')
                    .input('table_name', sql.VarChar, 'Orders_051')
                    .input('record_id', sql.Int, orderId)
                    .input('new_value', sql.VarChar, `Customer order: ${customer_name}, Total: GHC ${totalAmount.toFixed(2)}`)
                    .query(`
                        INSERT INTO Audit_Log_051 (username, action_type, table_name, record_id, new_value)
                        VALUES (@username, @action_type, @table_name, @record_id, @new_value)
                    `);
            }
            
            res.json({ 
                success: true, 
                order_id: orderId, 
                total: totalAmount,
                message: 'Order placed successfully' 
            });
            
        } catch (error) {
            await transaction.rollback();
            throw error;
        }
        
    } catch (error) {
        console.error('Customer order error:', error);
        res.status(500).json({ error: error.message || 'Failed to place order' });
    }
});

// Get customer orders
app.get('/api/orders', requireRole(['Admin', 'Manager']), async (req, res) => {
    try {
        if (!isDbConnected) return res.status(503).json({ error: 'Database unavailable' });
        
        const result = await pool.request()
            .query(`
                SELECT o.order_id, o.customer_name, o.customer_email, o.customer_phone, 
                       o.order_date, o.total_amount, o.payment_method, o.payment_status, o.order_status,
                       COUNT(oi.order_item_id) as item_count
                FROM Orders_051 o
                LEFT JOIN Order_Items_051 oi ON o.order_id = oi.order_id
                GROUP BY o.order_id, o.customer_name, o.customer_email, o.customer_phone, 
                         o.order_date, o.total_amount, o.payment_method, o.payment_status, o.order_status
                ORDER BY o.order_date DESC
            `);
        
        res.json(result.recordset);
        
    } catch (error) {
        console.error('Orders error:', error);
        res.status(500).json({ error: 'Failed to fetch orders' });
    }
});

// Get single order details - FIXED VALIDATION
app.get('/api/orders/:id', requireRole(['Admin', 'Manager']), async (req, res) => {
    try {
        if (!isDbConnected) return res.status(503).json({ error: 'Database unavailable' });
        
        const { id } = req.params;
        
        // Validate that id is a number
        const orderId = parseInt(id);
        if (isNaN(orderId) || orderId <= 0) {
            return res.status(400).json({ error: 'Invalid order ID. Must be a positive number.' });
        }
        
        // Get order header
        const orderResult = await pool.request()
            .input('order_id', sql.Int, orderId)
            .query('SELECT * FROM Orders_051 WHERE order_id = @order_id');
        
        if (orderResult.recordset.length === 0) {
            return res.status(404).json({ error: 'Order not found' });
        }
        
        // Get order items
        const itemsResult = await pool.request()
            .input('order_id', sql.Int, orderId)
            .query(`
                SELECT oi.*, p.product_name
                FROM Order_Items_051 oi
                JOIN Products_051 p ON oi.product_id = p.product_id
                WHERE oi.order_id = @order_id
            `);
        
        res.json({
            order: orderResult.recordset[0],
            items: itemsResult.recordset
        });
        
    } catch (error) {
        console.error('Order details error:', error);
        res.status(500).json({ error: 'Failed to fetch order details' });
    }
});

// Update order status - FIXED VALIDATION
app.put('/api/orders/:id/status', requireRole(['Admin', 'Manager']), async (req, res) => {
    try {
        if (!isDbConnected) return res.status(503).json({ error: 'Database unavailable' });
        
        const { id } = req.params;
        
        // Validate that id is a number
        const orderId = parseInt(id);
        if (isNaN(orderId) || orderId <= 0) {
            return res.status(400).json({ error: 'Invalid order ID. Must be a positive number.' });
        }
        
        const { order_status, payment_status } = req.body;
        
        await pool.request()
            .input('order_id', sql.Int, orderId)
            .input('order_status', sql.VarChar, order_status)
            .input('payment_status', sql.VarChar, payment_status)
            .query(`
                UPDATE Orders_051
                SET order_status = @order_status,
                    payment_status = @payment_status
                WHERE order_id = @order_id
            `);
        
        res.json({ success: true, message: 'Order updated' });
        
    } catch (error) {
        console.error('Update order error:', error);
        res.status(500).json({ error: 'Failed to update order' });
    }
});

// ========== SERVE HTML FILES ==========
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

app.get('/login', (req, res) => {
    res.sendFile(path.join(__dirname, 'login.html'));
});

app.get('/dashboard', (req, res) => {
    res.sendFile(path.join(__dirname, 'dashboard.html'));
});

app.get('/shop', (req, res) => {
    res.sendFile(path.join(__dirname, 'shop.html'));
});

app.get('/features', (req, res) => {
    res.sendFile(path.join(__dirname, 'features.html'));
});

app.get('/pricing', (req, res) => {
    res.sendFile(path.join(__dirname, 'pricing.html'));
});

app.get('/contact', (req, res) => {
    res.sendFile(path.join(__dirname, 'contact.html'));
});

app.get('/products', requireAuth, (req, res) => {
    res.sendFile(path.join(__dirname, 'dashboard.html'));
});

app.get('/customers', requireAuth, (req, res) => {
    res.sendFile(path.join(__dirname, 'dashboard.html'));
});

app.get('/sales', requireAuth, (req, res) => {
    res.sendFile(path.join(__dirname, 'dashboard.html'));
});

app.get('/employees', requireRole(['Admin', 'Manager']), (req, res) => {
    res.sendFile(path.join(__dirname, 'dashboard.html'));
});

app.get('/reports', requireRole(['Admin', 'Manager']), (req, res) => {
    res.sendFile(path.join(__dirname, 'dashboard.html'));
});

app.get('/audit', requireRole(['Admin']), (req, res) => {
    res.sendFile(path.join(__dirname, 'dashboard.html'));
});

app.get('/settings', requireAuth, (req, res) => {
    res.sendFile(path.join(__dirname, 'dashboard.html'));
});

// ========== ERROR HANDLING ==========
app.use((req, res) => {
    res.status(404).json({ error: 'Endpoint not found' });
});

app.use((err, req, res, next) => {
    console.error('Server error:', err);
    res.status(500).json({ error: 'Internal server error' });
});

// ========== START SERVER ==========
app.listen(PORT, () => {
    console.log('\n=================================');
    console.log('🚀 RETAIL MANAGEMENT SYSTEM 051 - PROFESSIONAL EDITION');
    console.log('=================================');
    console.log(`✅ Server running on http://localhost:${PORT}`);
    console.log(`✅ Database: RetailDB_051`);
    console.log(`✅ Unique Code: 051`);
    console.log('=================================\n');
    console.log('🛒 CUSTOMER SHOP:');
    console.log(`   http://localhost:${PORT}/shop`);
    console.log('=================================\n');
    console.log('📝 STAFF LOGIN:');
    console.log('   Admin:   admin_051 / Admin@123');
    console.log('   Manager: manager_051 / Manager@123');
    console.log('   Staff:   staff1_051 / Staff@123');
    console.log('   Staff:   staff2_051 / Staff@123');
    console.log('   Staff:   staff3_051 / Staff@123');
    console.log('   Guest:   guest_user_051 / Guest@123');
    console.log('=================================\n');
});

process.on('SIGINT', async () => {
    console.log('\n👋 Shutting down server...');
    try {
        await pool.close();
        console.log('✅ Database connection closed');
    } catch (err) {
        console.error('Error closing database:', err);
    }
    process.exit(0);
});