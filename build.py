import re,sqlite3,json
U='/mnt/user-data/uploads/'
txt=open(U+'collider_db__1_.sql').read().replace('`','')
db=sqlite3.connect(':memory:')
db.executescript("""
create table collisionevent(event_id,run_id,detector_id,collision_timestamp,total_energy,is_flagged);
create table detector(detector_id,name,location,status);
create table eventparticle(event_particle_id,event_id,particle_id,momentum_x,momentum_y,momentum_z,energy);
create table flaggedevent(flag_id,event_id,trigger_reason,flagged_timestamp);
create table particle(particle_id,name,symbol,mass,charge,lifetime,spin);
create table particledecay(decay_id,parent_particle_id,child_particle_id,branching_ratio);
create table run(run_id,run_number,start_timestamp,end_timestamp,description);""")
for m in re.finditer(r"INSERT INTO \w+ \([^)]*\) VALUES\n.*?;\n",txt,re.S): db.execute(m.group(0).replace("\\'","''"))
out={}
for t in ['collisionevent','detector','eventparticle','flaggedevent','particle','particledecay','run']:
    c=db.execute(f'select * from {t}'); out[t]=[list(r) for r in c]; print(t,len(out[t]))
json.dump(out,open('data.json','w'),separators=(',',':'))
