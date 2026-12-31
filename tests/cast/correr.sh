set -e
mkdir -p /tmp/cast; cd "$(dirname "$0")"; J=/tmp/cast/json.jar
curl -sSfL -o $J https://repo1.maven.org/maven2/org/json/json/20240303/json-20240303.jar
rm -f /tmp/cast/k.p12; keytool -genkeypair -alias a -keyalg RSA -dname CN=cast -storetype PKCS12 -keystore /tmp/cast/k.p12 -storepass secreto 2>/dev/null
D=../../android/app/src/main/java/app/nemo/tv
javac -encoding UTF-8 -nowarn -cp $J -d /tmp/cast $D/{Link,Chromecast,Dlna,NemoTv,SetupServer}.java Prueba.java
timeout 120 java -cp $J:/tmp/cast app.nemo.tv.Prueba /tmp/cast/k.p12
