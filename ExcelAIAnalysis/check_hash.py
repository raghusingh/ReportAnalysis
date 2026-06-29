import bcrypt, psycopg2
conn = psycopg2.connect(host="localhost", dbname="deliveryos", user="admin", password="admin123")
cur = conn.cursor()
cur.execute("SELECT password_hash FROM users WHERE username='admin'")
stored = cur.fetchone()[0]
print("Stored hash:", stored)
print("Match:", bcrypt.checkpw(b"admin123", stored.encode()))
