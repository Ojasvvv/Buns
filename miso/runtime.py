from pathlib import Path
import sys,os,subprocess
repo=Path.home()/'.hermes/hermes-agent'
profile=repo.parent/'profiles/daily'
def command(script):
    sys.path.insert(0,str(repo))
    from hermes_cli._launchers import runtime_command
    os.environ['HERMES_HOME']=str(profile)
    return runtime_command(repo,code=f"runpy.run_path({str(Path(script).resolve())!r},run_name='__main__')",home=profile)
if __name__=='__main__':
    c=command(sys.argv[1])
    os.execv(c[0],c+sys.argv[2:])
