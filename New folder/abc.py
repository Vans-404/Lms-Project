import cv2         #For seeing and understanding images (like QR codes).
import requests    #To grab info from websites and online services.
import validators #Checking if data (like website addresses) is in the right format
import base64     #To work with special online data codes.
import whois      #Finding out who owns a website and when it was created
import re         #To find specific text patterns.
import idna       #To understand international website names.
import tldextract #To break down website addresses into parts.
import time       #To keep track of time and wait.
import dns.resolver #To find website's computer address.
import ipwhois    #To find out who owns a computer address online.
import pyttsx3    #To make the program speak.
import tkinter as tk # create simple windows and buttons for the program's interface.
from tkinter import simpledialog, messagebox, filedialog #windows for asking questions, showing messages, and opening files.
from urllib.parse import urlparse  #To break down website addresses.
from Levenshtein import distance as levenshtein_distance  #To check how similar two pieces of text are.
import numpy as np #For working with numbers 

# Initialize TTS engine
engine = pyttsx3.init()
engine.setProperty('rate', 150)
engine.setProperty('volume', 1.0)

VIRUSTOTAL_API_KEY = "f4b3634d2bfc23df46a7b426416abc1b3a7ebaf0e657dd71d5a3a6d798dc5b94"

# Function to provide voice feedback
def speak(text):
    engine.say(text)
    engine.runAndWait()

#  VirusTotal API Request
def check_url_virustotal(url):
    if not validators.url(url):
        return "Invalid URL", None
    
    vt_url = "https://www.virustotal.com/api/v3/urls"
    headers = {
        "x-apikey": VIRUSTOTAL_API_KEY,
        "Content-Type": "application/x-www-form-urlencoded"
    }
    
    try:
        response = requests.post(vt_url, headers=headers, data={"url": url})
        response.raise_for_status()
        analysis_id = response.json()["data"]["id"]
        
        time.sleep(5)
        report_url = f"https://www.virustotal.com/api/v3/analyses/{analysis_id}"
        report_response = requests.get(report_url, headers=headers)
        report_response.raise_for_status()
        analysis_results = report_response.json()["data"]["attributes"]["results"]

        malicious_flags = [
            vendor for vendor, result in analysis_results.items()
            if result["category"] in ["malicious", "suspicious"]
        ]

        if malicious_flags:
            return f" Unsafe URL detected! Found in: {', '.join(malicious_flags)}", len(malicious_flags)
        else:
            return " URL appears safe.", 0
    except requests.exceptions.RequestException as e:
        return f" VirusTotal API Error: {str(e)}", None

#  QR Code Scanner from Camera
def qr_scanner_camera():
    cap = cv2.VideoCapture(0)
    detector = cv2.QRCodeDetector()
    
    speak("QR code scanner is running. Hold a QR code in front of the camera.")
    
    while True:
        _, frame = cap.read()
        data, bbox, _ = detector.detectAndDecode(frame)
        
        if bbox is not None and data:
            cap.release()
            cv2.destroyAllWindows()
            speak("QR code detected. Scanning the URL now.")
            process_url(data)
            return
        
        cv2.imshow("QR Code Scanner - Phishing Detection", frame)
        if cv2.waitKey(1) & 0xFF == ord('q'):
            break
    
    cap.release()
    cv2.destroyAllWindows()
    speak("Stay safe!")

#  QR Code Scanner from Image File
def qr_scanner_file():
    file_path = filedialog.askopenfilename(title="Select QR Code Image", filetypes=[("Image Files", ".png;.jpg;.jpeg;.bmp")])
    if not file_path:
        return
    
    image = cv2.imread(file_path)
    detector = cv2.QRCodeDetector()
    data, bbox, _ = detector.detectAndDecode(image)
    
    if bbox is not None and data:
        speak("QR code detected. Scanning the URL now.")
        process_url(data)
    else:
        messagebox.showerror("Error", "No QR code detected in the selected image.")

# Process a given URL
def process_url(url):
    results = []
    results.append(f"\n Scanning URL: {url}\n")
    speak("Scanning the URL now.")
    
    results.append(check_url_virustotal(url)[0])
    
    messagebox.showinfo("Scan Results", "\n".join(results))

#  GUI for Selection
def start_gui():
    root = tk.Tk()
    root.withdraw()
    
    choice = simpledialog.askinteger("Phishing Scanner", "Choose an option:\n1. QR Code Scan (Camera)\n2. QR Code Scan (File)\n3. Enter URL")
    
    if choice == 1:
        qr_scanner_camera()
    elif choice == 2:
        qr_scanner_file()
    elif choice == 3:
        url = simpledialog.askstring("URL Scanner", "Enter URL to scan:")
        if url:
            process_url(url)
    else:
        messagebox.showerror("Error", "Invalid choice!")

if __name__ == "_main_":
    start_gui()