FROM prosodyim/prosody:13.0
COPY prosody.cfg.lua /etc/prosody/prosody.cfg.lua
RUN mkdir -p /opt/prosody-modules && chown prosody:prosody /opt/prosody-modules \
    && prosodyctl install --server=https://modules.prosody.im/rocks/ mod_sasl2 \
    && prosodyctl install --server=https://modules.prosody.im/rocks/ mod_sasl2_bind2 \
    && prosodyctl install --server=https://modules.prosody.im/rocks/ mod_sasl2_fast \
    && prosodyctl install --server=https://modules.prosody.im/rocks/ mod_sasl2_sm
